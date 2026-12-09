# 18 — Fase 04: plano técnico (SEO, performance/escala, qualidade)

> Responsável: **adm-eng** · 2026-11-17 · Status: **PLANO, sem implementação.**
> **Gate (Etapa 0, do manager):** nada daqui começa antes de fechar a correção de atualização (docs/17 A3–A6 + `UpdateStatus`) e de o manager validar resultados × oficial.
> Restrições: sem anúncios, AdSense, telemetria ou analytics; sem deploy público; nada na VPS; D21 (dois root layouts) preservado; apostas só no navegador.
> Cobre as Etapas **1** (SEO técnico), **2** (performance/escala) e **6** (qualidade) do pedido do usuário. UX, editorial e publicidade são do adm-design (**docs/19**, ainda não entregue); a divisão em §8 deixa os pontos de integração marcados.

## 0. Estado atual (base medida no código em 17/11)

| Item | Hoje | Onde |
|---|---|---|
| URLs | `/`, `/[slug]`, `/[slug]/concurso/N`, `/[slug]/historico`, `/[slug]/historico/pagina/N`, `/[slug]/conferir`, `/conferir`, institucionais | `src/app/(informativo|ferramentas)` |
| Metadados | `generateMetadata` com título/descrição por modalidade; `canonical` relativo + `metadataBase` vindo de `SITE_URL`; `noindex,follow` nos estados `unavailable` | páginas + layouts |
| Sitemap | arquivo único; D35 (só modalidade com dado real); todos os concursos; `revalidate` 3600 | `src/app/sitemap.ts` |
| robots | `allow: /`; sitemap só se houver `SITE_URL` | `src/app/robots.ts` |
| JSON-LD | `WebSite`, `Organization`, `BreadcrumbList`, `Event` (concurso) | `components/lottery/structured-data.ts` |
| Open Graph/Twitter | **ausente** | — |
| Render | informativo = ISR (60–3600 s; docs/17 D56); ferramentas = dinâmico com **nonce de CSP por request** (`connection()`) | `src/proxy.ts`, `lib/security/headers.ts` |
| CSP | informativo: `script-src 'self' 'unsafe-inline'` (risco aceito na D21); ferramentas: nonce + `strict-dynamic` | `headers.ts` |
| Fontes | Inter via `next/font` (self-host) | layouts |
| Imagens | nenhuma raster nem `next/image` (só `icon.svg`) | — |
| sharp | dependência opcional do Next; o lockfile tem `@img/sharp-linuxmusl-{x64,arm64}` | `package-lock.json` |
| Lighthouse CI | `@lhci/cli`, 6 URLs (só Mega), desktop; perf ≥ 0,95, a11y = 1, BP ≥ 0,9 | `lighthouserc.json` |
| a11y | axe nos E2E | `tests/e2e/acessibilidade.spec.ts` |

**Defeitos de SEO já visíveis:**

- **S1:** `eventJsonLd` emite `url: baseUrl` (a home), não a URL do concurso.
- **S2:** o `Event` usa `EventScheduled` também para sorteio passado. Não é enganoso, mas não é elegível a rich result: a Google exige evento presencial com público.
- **S3:** sem Open Graph/Twitter.
- **S4:** o `lighthouserc` cobre só a Mega e aponta para o concurso 3084, um número fixo de fixture.
- **S5:** histórico paginado inteiro indexável. Conteúdo é só lista de links, duplicando as páginas de concurso.

## 1. Etapa 1 — SEO técnico

### 1.1 URLs e canonical

- **Mantidas:** são amigáveis e estáveis (R2: slug exato, sem variações de caixa ou espaço).
- **Canonical** absoluto via `metadataBase` em todas as páginas indexáveis. **Sem** canonical apontando para a página 1 a partir das páginas N (anti-padrão do Google).
- `?concurso=N` no conferidor: canonical sempre `/[slug]/conferir`, sem a query.
- **`SITE_URL` obrigatório em produção.** O build/start falha (assert no layout) se `NODE_ENV=production` e `SITE_URL` estiver ausente ou não for `https://`. Isso evita canonical relativo e o vetor de Host header (§3.4).

### 1.2 Metadados dinâmicos

| Página | `title` (≤ 60 caracteres) | `description` (≤ 155 caracteres) |
|---|---|---|
| Hub | `Resultado da {Modalidade} hoje — concurso {N}` | dezenas do último concurso + data + "confira online grátis" |
| Concurso | `{Modalidade} {N}: resultado de {dd/mm/aaaa}` | dezenas sorteadas, acumulou/ganhadores da faixa 1, próximo concurso |
| Histórico p.1 | `Histórico de resultados da {Modalidade}` | últimos concursos e intervalo de datas |
| Conferidor | (já existe) | (já existe) |

Tudo vem do `Draw` real. No estado `unavailable` permanece o `noindex`. Nenhum texto promete prêmio.

### 1.3 Sitemap

- **Particionar por modalidade** com `generateSitemaps()`: `/sitemap/static.xml` mais `/sitemap/{id}.xml` por modalidade habilitada **com dado real** (D35). O índice é gerado pelo Next.
- O limite do protocolo é 50.000 URLs ou 50 MB; hoje são cerca de 24 mil concursos no total. Uma modalidade passaria de 50 mil só após backfill completo da Quina (cerca de 7,2 mil): margem ampla. Sub-partição (`{id}-{bloco}`) só se alguma passar de 40 mil.
- `lastModified` = data real do sorteio (concurso), `checkedAt` do snapshot (hub/histórico) e data do arquivo (institucionais). Nunca `new Date()` em toda requisição, que hoje é o fallback `agora`: remover.
- **Fora do sitemap:** histórico página ≥ 2 (§1.5), páginas `unavailable` e o conferidor sem modalidade (`/conferir` fica; é a página de escolha).

### 1.4 robots

- Mantém `allow: /` (D2: o conferidor é indexável).
- `Disallow: /api/` (a API JSON não é conteúdo para busca).
- `sitemap:` absoluto.
- Sem `Crawl-delay` (o Google ignora); o controle fica no edge (§2.6).

### 1.5 Paginação do histórico (decisão)

- **`/[slug]/historico` (p.1): indexável.** É a porta de entrada da intenção "resultados anteriores".
- **Páginas ≥ 2: `noindex, follow`.** Mantêm o rastreamento dos links (os concursos também estão no sitemap) sem indexar listas que duplicam o conteúdo das páginas de concurso.
- Canonical autorreferente. Links `prev/next` só como navegação visível (o Google não usa `rel=prev/next`).

### 1.6 JSON-LD (sem marcação enganosa)

| Tipo | Onde | Regra |
|---|---|---|
| `WebSite` + `Organization` | home | sem `SearchAction` (não há busca interna); sem logo da CAIXA; `Organization` = o portal |
| `BreadcrumbList` | todas exceto a home | igual à trilha visível |
| ~~`Event`~~ → **`WebPage`** | concurso | **Revisado em 17/11 (ressalva 3 do manager), conforme as diretrizes do Google** ([Event structured data](https://developers.google.com/search/docs/appearance/structured-data/event)). `Event` exige `location` + `location.address` (`PostalAddress`), evento "bookable to the general public" e que aconteça em local físico; a página de resultado é o registro de um sorteio passado, sem ingresso nem participação de público. Seria marcação inadequada, então **remover o `Event`** (também resolve S1/S2). Usar `WebPage` com `name`, `url` canônica, `description`, `inLanguage` e `isPartOf` (`WebSite`), mais o `BreadcrumbList`. Sem `Article` (não há autoria ou editorial por concurso), sem `organizer` e sem `location` inventados. |
| `ItemList` | histórico p.1 | lista dos concursos da página (URL + nome) |
| `FAQPage` | **só** se o docs/19 trouxer FAQ real e visível na página | a Google limita o rich result de FAQ desde 2023; vale só como semântica |
| `Dataset` | **não usar** | exige licença/criador do dado (dado da CAIXA, licença não declarada): seria marcação imprecisa |

Validação automática: §3.1.

### 1.7 Open Graph / Twitter

- `openGraph` + `twitter: summary_large_image` em todas as páginas indexáveis: título, descrição, URL canônica, `locale: pt_BR`, `siteName`.
- **Imagem OG:** `opengraph-image.tsx` **por modalidade** (hub, concurso e histórico herdam), gerada por `next/og` (satori + resvg-wasm; **não usa sharp**). Contém nome da modalidade + cor do token + nome do portal; **sem logo, marca ou cores oficiais da CAIXA**.
  - É estática: sem dado, pré-renderizada no build, custo zero em runtime.
- **OG por concurso, com as dezenas: NÃO nesta fase.** Cada robô de rede social dispararia render de imagem com CPU na VPS de 2 OCPU. Reavaliar com CDN.

### 1.8 Renderização para buscadores e thin content

- O SSR/ISR já entrega o HTML completo. Nada depende de JS no cliente para o conteúdo indexável (verificado no E2E com JS desligado: §3.1).
- **Thin content:**
  - A página de concurso precisa de, no mínimo: dezenas, rateio completo, ganhadores por local (quando houver), estimativa e data do próximo concurso, e links para o anterior/próximo/hub/conferidor. Tudo do `Draw` real.
  - O texto editorial fixo por modalidade (regras resumidas, preço verificado com data) vem do docs/19.
  - Página `unavailable`/`parcial` sem rateio continua `noindex` até completar (D28).

## 2. Etapa 2 — Performance e escala (VPS Oracle 2 OCPU/12 GB, Docker, Coolify, Cloudflare futuro)

### 2.1 Cache por camada

| Camada | Informativo (ISR) | Ferramentas (conferir) | API resultados | `/api/health` | `/_next/static/*` |
|---|---|---|---|---|---|
| Next (origem) | `revalidate` 60/600/3600 (D56); o Next emite `s-maxage=<revalidate>, stale-while-revalidate` | dinâmico, `private, no-store` | `Cache-Control` por estado (já existe) | `no-store` | `public, max-age=31536000, immutable` |
| Cloudflare (futuro) | Cache Rule "eligible", **respeitar o header de origem**; Edge TTL ≤ `revalidate`; Browser TTL = respeitar (sem `max-age` no navegador) | **BYPASS** | respeitar a origem | **BYPASS** | cache longo |

**Conflito entre CSP com nonce e cache de HTML (decisão):**

- **Ferramentas: NUNCA cachear HTML em nenhuma camada.** O nonce é por resposta; reaproveitar o HTML cacheado tornaria o nonce público e fixo e anularia a CSP. A rota já é dinâmica (`connection()`).
- **Informativo:** não tem nonce (CSP estática com `'unsafe-inline'`, D21), então o HTML é cacheável sem conflito.
- **Antes de anúncios** (pendência), endurecer a CSP informativa sem nonce, para não quebrar o cache: hashes de scripts inline ou `strict-dynamic` com hash. Fica para uma decisão futura (§7).

### 2.2 Invalidação quando o daemon grava um concurso novo (decisão)

- **Escolha: tempo curto, sem purge.** Origem: ISR de 60 s nos hubs. CDN futura: respeitar o `s-maxage=60` (com SWR).
  - Atraso máximo: polling (≤ 10 min) + 60 s + 60 s (edge).
  - Não exige segredo, endpoint nem chamada de saída para a CDN. D22 e D56 continuam valendo.
- **Alternativa adiada:** o daemon chamaria a API de purge do Cloudflare por URL (só saída; token em secret do Coolify) após gravar um concurso novo. Só se a medição mostrar que o atraso de cerca de 2 min incomoda. Exige decisão do usuário (credencial nova e host novo na allowlist de saída).

### 2.3 Reduzir JS e peso

- **Medição por rota:** script de teste sem dependência nova (`tests/support/bundle-report.ts`). Lê os manifests do `.next` após o build e soma o JS gzip carregado por rota. Falha se passar do orçamento.
- **Orçamento (gzip, first load):**
  - informativo ≤ 90 KB;
  - conferidor ≤ 160 KB;
  - páginas institucionais ≤ 80 KB.
- **Lazy loading:** `next/dynamic` só para partes secundárias do conferidor (ex.: painel de resultado detalhado, aposta-espelho), nunca para o volante (LCP).
- Server Components por padrão; `'use client'` só onde há interação (hoje são 10 arquivos; revisar cada um).
- **Fontes:** Inter via `next/font` já está self-hosted. Usar `subsets: ['latin']`, `display: 'swap'` e só os pesos usados.
- **Imagens:** não há raster. Se o docs/19 trouxer imagens, usar SVG ou `next/image` com tamanhos explícitos (CLS). Avaliar `images.unoptimized: true` para não depender do sharp em runtime (§2.5).

### 2.4 Consultas à fonte oficial

Já centralizadas no daemon (docs/17): 1 req/5 s global, cerca de 50 GETs por dia. Nenhuma página consulta a CAIXA, e o tráfego de usuários não gera requisição à fonte. **Invariante a testar** (§3.5).

### 2.5 Docker multi-arch (ARM64 + AMD64)

- A base `node:22-alpine` está fixada por **digest de índice multi-arch** (já está).
- Build: `docker buildx build --platform linux/amd64,linux/arm64`. Na CI, com QEMU, só para validar; sem push/deploy nesta fase.
- **sharp:** o lockfile já tem `@img/sharp-linuxmusl-arm64` e `-x64`. Com `npm ci --ignore-scripts`, os binários pré-compilados `@img` são escolhidos por plataforma (não precisam de script de instalação).
  - Mesmo assim, como não há imagens raster, a recomendação é `images.unoptimized: true`, o que tira o sharp do caminho crítico.
  - A validação na CI é o build arm64 + `node -e "require('sharp')"` só se o sharp continuar sendo usado.
- Nenhuma outra dependência nativa (verificar com `npm ls --all | grep -i gyp` no plano de teste).

### 2.6 Metas (aceite)

| Métrica | Meta (p75, mobile) | Como medir |
|---|---|---|
| LCP | ≤ 2,5 s | Lighthouse CI (mobile + desktop) |
| INP | ≤ 200 ms | Lighthouse (TBT como proxy) + teste manual do volante |
| CLS | ≤ 0,1 | Lighthouse |
| TTFB origem (ISR hit) | ≤ 200 ms p95 | teste de carga |
| TTFB conferidor (dinâmico) | ≤ 400 ms p95 | teste de carga |

**Lighthouse por rota**, todas as modalidades habilitadas, com URLs **geradas do snapshot E2E** (sem número fixo, corrige S4):

- Performance ≥ 0,95 (desktop) e ≥ 0,90 (mobile);
- Accessibility = 1;
- Best Practices ≥ 0,95;
- **SEO ≥ 0,95** (nova assertion).

### 2.7 Teste de carga progressivo

- **Ferramenta:** `npx autocannon@<versão fixa>` (Node, sem instalar no projeto). k6 fica como alternativa se o adm-eng aprovar um binário externo.
- **Ambiente:** a imagem de produção local (`docker run --cpus=2 --memory=6g`, emulando a VPS), `DATA_DIR` com snapshot real, `.gate.lock`, nunca contra servidor de terceiros.

| Rodada | Cenário | Carga | Aceite |
|---|---|---|---|
| L1 | home, hub, concurso, histórico p.1 (ISR hit) | 50 → 200 → 500 conexões, 60 s cada | p95 < 200 ms, 0 erros, RSS estável |
| L2 | idem, **sem CDN** (pico da Mega da Virada: 50 mil req/min ≈ 830 rps) | 1.000 rps sustentado por 5 min | p95 < 500 ms, erros < 0,1 % |
| L3 | conferidor (dinâmico, nonce) | 20 → 50 → 100 rps | p95 < 400 ms; registrar o rps máximo com p95 < 1 s |
| L4 | tempestade de revalidação (`revalidate` expira durante a carga) | L1 + espera de 61 s | sem pico de erro; 1 regeneração por rota |
| L5 | mistura realista (70 % hub/concurso, 20 % conferidor, 10 % histórico) | 1.000 rps | igual à L2 |

**Risco principal esperado:** o conferidor (SSR por request por causa do nonce) é o gargalo de CPU. Se a L3 ficar abaixo de cerca de 150 rps:

- otimizar o SSR (dados mínimos no payload);
- ou rodar 2 réplicas do container web (o ISR é por réplica e lê o mesmo volume);
- ou rate limit no edge.

A decisão vem com os números.

- **Memória:** `NODE_OPTIONS=--max-old-space-size=1536` no container web; limite do container em 2 GB; daemon com 256 MB. Medir o RSS na L2/L5 e ajustar.
- Cache ISR em disco (`.next/cache`) no volume gravável (já previsto no Dockerfile).

## 3. Etapa 6 — Qualidade

### 3.1 SEO automatizado

- **Unitários:**
  - `sitemap` (partições, D35, sem `new Date()`, URLs absolutas);
  - `robots` (Disallow `/api/`, sitemap absoluto);
  - `generateMetadata` de cada rota (title, description, canonical, robots por estado, OG);
  - JSON-LD: valida contra um schema mínimo próprio (tipo, campos obrigatórios, `url` = canônica, nenhum campo inventado) com Zod. Sem dependência nova.
- **E2E (Playwright):** para cada modalidade habilitada, buscar hub/concurso/histórico. Verificar:
  - `<link rel=canonical>` absoluto;
  - JSON-LD com parse OK;
  - `meta robots` correto (p.2 noindex);
  - OG presente;
  - **conteúdo visível com JS desligado**.

### 3.2 Lighthouse CI

- URLs geradas do snapshot E2E para as 4 modalidades habilitadas.
- Presets mobile e desktop.
- Assertions de §2.6, com `numberOfRuns: 3`.
- Roda só com `.gate.lock`.

### 3.3 a11y e regressão

- axe em todas as rotas e modalidades (estender o `acessibilidade.spec.ts`).
- A regressão das modalidades (sentinela, conferência T-casos do docs/07) continua obrigatória em cada PR.

### 3.4 Segurança (auditor-seg ao fim)

- **Cabeçalhos** por classe (D21): teste unitário + E2E (já existe; estender a rotas novas, sitemap partido, `opengraph-image`).
- **CSP:** a ferramenta nunca usa `'unsafe-inline'` em script; `opengraph-image` não serve HTML.
- **Cache poisoning:**
  - nenhuma resposta cacheável varia por header não listado em `Vary`;
  - query strings não afetam o HTML do ISR;
  - `?concurso=` só no conferidor (dinâmico);
  - a CDN futura usa a chave de cache padrão, sem cookies.
- **Host header:** URLs absolutas só de `SITE_URL` (§1.1), nunca de `Host`/`X-Forwarded-Host`. Teste: request com `Host: evil.example` não muda canonical, sitemap nem OG.
- **Rate limit no edge (futuro):** documentar regras (por IP, no conferidor e na API) para o Cloudflare. Na origem, nada nesta fase.

### 3.5 Invariantes

- Nenhuma requisição à CAIXA no caminho de request: teste que mocka `http.ts` e falha se for chamado durante o render.
- Nenhum script de terceiros.
- Nenhum analytics.

## 4. Divisão por agente e etapas (ordem; integrada ao docs/19 em 17/11)

Pré-condição: o **gate da Etapa 0** (manager). Escopo: só as modalidades de `listEnabled()` (§7). Cada etapa é um PR com gates próprios (format, tsc, lint, vitest, coverage) e aceite próprio; build, Playwright, LHCI e carga só com `.gate.lock`. Os códigos entre parênteses (3A, 4A–4C, 5A) referem-se ao docs/19 §4.1.

| # | Etapa | Agente | Entrega | Aceite mensurável |
|---|---|---|---|---|
| 1 | **A** | adm-eng | `SITE_URL` obrigatório em produção; `robots` com `Disallow: /api/`; `lighthouserc` gerado de `listEnabled()` + snapshot E2E (S4) | testes unitários; LHCI roda nas 4 modalidades sem URL fixa |
| 2 | **B** | op-logica | builders puros de metadata e JSON-LD (`src/lib/seo/*`): `WebPage`/`CollectionPage` (hub)/`ItemList`/`FAQPage`/`BreadcrumbList` (D59, D63), OG metadata, **escape de `<`, `>`, `&`, U+2028/U+2029 no `JsonLd`** (docs/13 BAIXO-2, antecipado: o FAQ vai para o JSON-LD); schema Zod | 100 % das rotas com teste de metadata/JSON-LD; teste de escape |
| 3 | **C** | op-logica | sitemap particionado (D58); `lastModified` real; histórico ≥ 2 fora; **URLs editoriais só de páginas publicadas** (D65) | testes de sitemap; partição < 40 mil URLs; página não publicada ausente |
| 4 | **3A** | op-front + adm-design | UX-1..UX-8 do docs/19 §1.2 (baseline de UX/a11y) | axe = 0 violações nas rotas atuais; E2E das correções |
| 5 | **D** | op-front | aplicar B/C nas páginas existentes; `noindex` no histórico ≥ 2; Breadcrumb visível = JSON-LD | E2E de SEO §3.1 verde |
| 6 | **V1** | **adm-eng** (verificação de fatos) | **Registro de fatos** `docs/07` §15 (D64): cada fato editorial com `id`, texto exato, `sourceUrl` oficial, data e trecho conferido. Leitura **somente** das URLs do docs/01 §7, sem scraping, com o lote de GETs autorizado pelo manager (regra 7). Itens sem confirmação vão para **BLOQUEADO**. | 100 % dos fatos usados pelo 4B com status `verificado`; lista de bloqueados publicada |
| 7 | **4B** | adm-design (copy) + adm-eng (contrato) | copy factual dos 7 pilares em `src/lotteries/<id>/editorial.ts`, validada por Zod. Todo número vem de `rules.ts` ou de um `factId` do registro V1, **nunca** literal no texto. | Zod verde; nenhum `factId` bloqueado ou inexistente; similaridade entre modalidades < limite (§8.1) |
| 8 | **V2** | **auditor-seg** (fidedignidade) | auditoria por amostragem do registro V1 e da copy 4B contra as páginas oficiais | sem divergência; achado → volta ao V1/4B |
| 9 | **4C / E** | op-front + adm-design | 5 rotas editoriais + bloco anti-thin do hub/concurso + `ModalitySubnav` (CTA D21 `<a href>`) + teste de classe de rota `como-conferir` = `informativo`; publica **só** páginas com `published: true` (D65) | E2E com JS desligado; volume mínimo do docs/19 §2.3; contagem de palavras automatizada |
| 10 | **F** | op-front | `opengraph-image` por modalidade (`next/og`, sem marca da CAIXA) | validação do adm-design; 1200×630, < 100 KB |
| 11 | **G** | adm-eng | `bundle-report` + orçamentos (90/160 KB); `images.unoptimized` | build falha acima do orçamento |
| 12 | **5A** | op-front + adm-design + auditor-seg | esqueleto **inativo** `AdSlot`/`AdCarousel` (D66) + regra ESLint de isolamento | §8.2: 0 bytes de JS e 0 nós de anúncio no HTML com `adsEnabled=false`; CLS ≤ 0,001 no preview de teste |
| 13 | **H** | op-front | reduzir JS (lazy secundário, revisão dos `'use client'`) | orçamento de G atendido em todas as rotas |
| 14 | **I** | adm-eng | buildx multi-arch na CI (sem push) + smoke do CLI e do servidor em arm64 | job verde amd64 + arm64 |
| 15 | **L** | op-front | axe em todas as rotas (incluindo editoriais e preview do carrossel) + LHCI mobile/desktop | a11y = 1; **SEO = 1** nas indexáveis; perf ≥ 0,90 mobile e ≥ 0,95 desktop; CLS ≤ 0,05 global |
| 16 | **J** | adm-eng | teste de carga L1–L5 (`docs/20-carga.md`), incluindo as rotas editoriais | metas de §2.7 ou plano de mitigação aprovado |
| 17 | **K** | adm-eng | regras de CDN/Cloudflare (cache, bypass, rate limit, WAF), só documentação | revisão do auditor-seg |
| 18 | **M** | auditor-seg | auditoria final: cabeçalhos, CSP, cache poisoning, Host header, isolamento de anúncios, fidedignidade | sem achado alto |
| 19 | **N** | manager | aceite da fase | todos os aceites acima |

Dependências: B → D; C → 9; 3A ∥ (A, B, C); V1 → 4B → V2 → 9; 9 → F, L; 11 → 12 → 13 → 15; 16 depois de 9 e 13.

## 5. Riscos e pendências

| # | Risco / pendência | Tratamento |
|---|---|---|
| P1 | Acesso da VPS à CAIXA (anti-bot) não testado | pendência do docs/17 §6; não afeta SEO, afeta frescor |
| P-legal | CMP/LGPD e consentimento antes de anúncios ou analytics | fora desta fase; obrigatório antes de qualquer script de terceiros |
| P-CSP | CSP informativa com `'unsafe-inline'` (D21) | endurecer (hash/strict-dynamic) **antes** de anúncios, sem quebrar o cache (§2.1) |
| P-CDN | Cloudflare ainda não existe | §2.1/§3.4 e etapa K como documentação; purge por API só com decisão do usuário (§2.2) |
| R1 | O conferidor dinâmico é o gargalo de CPU no pico | medir na L3/L5; mitigar conforme §2.7 |
| R2 | Conteúdo fino nas páginas de concurso antigas | conteúdo mínimo do §1.8; `noindex` em parciais/indisponíveis |
| R3 | Domínio e `SITE_URL` ainda indefinidos | canonical, sitemap e OG dependem disso; o assert de A impede subir sem |
| R4 | OG dinâmico por concurso cobraria CPU | adiado (§1.7) |
| R5 | `sharp` multi-arch | `images.unoptimized` ou validação arm64 (etapa I) |

## 6. Decisões propostas (registrar no docs/00 após aprovação do manager)

- **D57:** histórico p.1 indexável e p. ≥ 2 com `noindex,follow` e fora do sitemap.
- **D58:** sitemap particionado por modalidade (`generateSitemaps`), D35 mantido.
- **D59:** JSON-LD restrito a `WebSite`/`Organization`/`BreadcrumbList`/`WebPage` (concurso)/`ItemList` (histórico p.1). **Sem `Event`**, porque as diretrizes do Google o reservam para eventos físicos abertos ao público e exigem endereço. Sem `Dataset`. `FAQPage` só com FAQ real.
- **D60:** OG estático por modalidade via `next/og`; nada por concurso nesta fase.
- **D61:** o HTML de ferramentas (nonce) nunca é cacheado; invalidação por tempo curto (sem purge) e purge por API só com decisão do usuário.
- **D62:** `SITE_URL` é obrigatório em produção, e URLs absolutas nunca vêm do Host header.

## 7. Aprovação do manager (2026-11-17) e ressalvas incorporadas

O plano e as D57–D62 foram aprovados como **plano**. As ressalvas valem sobre todo o documento:

1. **Gate da Etapa 0.** Nada da Fase 04 é implementado antes de A3–A6 + `UpdateStatus` e da validação de resultados × oficial, que é do manager.
2. **Escopo: só as modalidades HABILITADAS** (Mega-Sena, Quina, Lotofácil, Lotomania). O ciclo 3.2–3.4 fica pendente de decisão do usuário. Sitemap, metadados, Lighthouse, axe, E2E de SEO e o teste de carga são **parametrizados por `listEnabled()`** e pelo snapshot E2E, **sem lista fixa de modalidades nem número de concurso fixo**. Uma modalidade habilitada no futuro entra sozinha.
3. **JSON-LD:** o `Event` foi substituído por `WebPage` (§1.6, D59), conforme as diretrizes do Google.
4. **"Atualizado em" no HTML cacheado.** O `UpdateStatus` (docs/17 §3.2) é renderizado no servidor com as datas do **snapshot/status** (`lastSuccessAt`, `lastNewContestAt`, `checkedAt`), nunca com a hora do request.
   - Assim, a página servida do cache do ISR ou da CDN mostra a data verdadeira do dado que ela contém: data e conteúdo vêm do mesmo render e são sempre coerentes. O atraso extra fica limitado a `revalidate` + Edge TTL (cerca de 2 min).
   - Nada de tempo relativo calculado no servidor ("há 5 min"), que congelaria no cache. Se o docs/19 pedir tempo relativo, ele é calculado no cliente a partir do ISO absoluto, sem script de terceiros.
   - **Teste (etapa D/L):** E2E que lê o mesmo HTML duas vezes, com intervalo, e verifica que o carimbo é o do `status.json` do snapshot E2E, não o horário da requisição.

## 8. Integração com o docs/19 (UX, editorial e publicidade), 2026-11-17

### 8.1 Rotas editoriais × SEO

| Rota (docs/19 §2.2) | Indexação | Canonical | JSON-LD | `revalidate` | Sitemap |
|---|---|---|---|---|---|
| `/[slug]` (hub + bloco editorial) | index | autorreferente | `CollectionPage` (subtipo de `WebPage`) + `BreadcrumbList` | 60 | sim (D35) |
| `/[slug]/concurso/[n]` | index; `noindex` em `parcial`/`unavailable` | autorreferente | `WebPage` + `BreadcrumbList` | 600 | sim |
| `/[slug]/historico` | index (p.1) / `noindex,follow` (≥ 2) | autorreferente | `ItemList` + `BreadcrumbList` (p.1) | 60 / 3600 | só p.1 |
| `/[slug]/como-jogar`, `/como-conferir`, `/regras-e-premiacao` | index **se publicada** (D65) | autorreferente | `WebPage` + `BreadcrumbList` | 3600 | se publicada |
| `/[slug]/calendario-de-sorteios` | index **se publicada**; ver a divergência X2 | autorreferente | `WebPage` + `BreadcrumbList` | 600 | se publicada |
| `/[slug]/perguntas-frequentes` | index se publicada | autorreferente | `FAQPage` (1:1 com o visível) + `BreadcrumbList` | 3600 | se publicada |

- As rotas editoriais são estáticas por modalidade (`generateStaticParams` sobre `listEnabled()`) e **não dependem do snapshot**, exceto o bloco dinâmico do calendário e do hub. Página **não publicada** responde **404** (não `noindex`), para não expor template vazio.
- **Classe de rota:** `FERRAMENTAS_RE` (`/^\/(?:[a-z0-9-]+\/)?conferir\/?$/`) não casa com `/[slug]/como-conferir`, que fica `informativo`. É obrigatório um teste explícito em `headers.test.ts`.
- **Anti-thin e anti-duplicação (mensurável):**
  - (a) volume mínimo de palavras do docs/19 §2.3 por página, contado no HTML renderizado sem o boilerplate de header/footer;
  - (b) **similaridade entre a mesma página de modalidades diferentes**: Jaccard de shingles de 5 palavras **< 0,5**;
  - (c) ao menos um bloco exclusivo derivado de `rules` ou de um fato específico da modalidade.
  - Os três viram testes automáticos na etapa 9; a modalidade que não passar não publica a página.
- **Metadados:** `title` e `description` únicos por rota e modalidade (teste de unicidade sobre todas as URLs do sitemap).

### 8.2 Cotas publicitárias × performance, CSP e cache

- **Inativo de verdade (D66):** com `adsEnabled=false`, `AdSlot`/`AdCarousel` retornam `null` no servidor. O HTML fica sem nenhum nó, script ou `<link>` de terceiros e sem `'use client'` hidratado. Teste: o HTML das rotas informativas não contém `data-ad-`, e o bundle-report não lista chunks de `components/ads`.
- **`debugLayoutPreview`:** só em teste/Storybook. Em `NODE_ENV=production` é ignorado, com assert.
- **Laterais em ≥ 1280px:** só CSS (`hidden xl:block`). O servidor não conhece o viewport, então o mesmo HTML vale para todos e o **cache ISR/CDN é preservado**: o HTML não varia por dispositivo nem por `User-Agent`, e não há `Vary` novo.
- **Container:** o `max-w-[1320px]` só entra com `adsEnabled=true`.
- **Quando ativo (fase futura, não agora):**
  - reserva fixa no SSR (`contain: layout size`);
  - criativos com `loading="lazy"`, `fetchpriority="low"` e dimensões explícitas, fora do caminho do LCP (h1, dezenas e `UpdateStatus` primeiro);
  - carrossel ≤ 4 KB gzip, sem biblioteca;
  - campanhas avaliadas no render do ISR, com rotação só no cliente (nunca por request, para não quebrar o cache);
  - no mobile, uma única instância por cota reposicionada por CSS, sem DOM duplicado por breakpoint (evita impressão dupla).
- **CSP:** nenhuma mudança agora. A ativação depende do P-CSP (hash/`strict-dynamic` sem nonce, compatível com cache), do P-legal (CMP) e do auditor-seg.
- **Proibido:** anúncios em `(ferramentas)`, nas institucionais e no conferidor (regra ESLint + teste sentinela).

### 8.3 Verificação de fatos (D64)

- O docs/19 §2.4 lista como "verificados" fatos vindos do docs/07: preços, rateios em %, Teimosinha, Bolão, Virada e especiais. **Nenhum deles vai para página pública sem passar pelo V1 (adm-eng) e pelo V2 (auditor-seg).**
- **Registro:** o V1 grava cada fato no **registro de fatos** (`docs/07` §15): `factId`, modalidade, texto exato, `sourceUrl` oficial (docs/01 §7), data da leitura e trecho conferido.
- **Leitura:** só das páginas oficiais da allowlist do docs/01 §7, por GET de leitura no ritmo da regra 7, com o lote autorizado pelo manager. **Sem scraping.**
- **Fica FORA das páginas** até verificação:
  - preço do Super Sete;
  - preço do bilhete da Federal;
  - lista de times;
  - rateios em % não conferidos;
  - prazo de prescrição;
  - dias da semana e horários de sorteio (X2);
  - tudo que o V1 não confirmar.
- **Referência na copy:** o conteúdo cita os fatos por `factId`. O validador Zod rejeita fato inexistente ou bloqueado, e a página com bloco faltante não publica (D65).
- **Números:** preços e regras numéricas vêm **só** de `rules.ts` (`price.validFrom` + `sourceUrl`). O texto nunca repete número literal.

### 8.4 Divergências docs/18 × docs/19 (decisão do manager)

| # | Ponto | docs/19 | Recomendação do adm-eng |
|---|---|---|---|
| X1 | Fatos "verificados" (§2.4) | trata o docs/07 como verificado e publicável | **Não publicar sem V1/V2** (D64). O docs/07 foi verificado em 11–12/11, sem registro por fato. |
| X2 | Calendário de sorteios | página própria; dias da semana a auditar; regras de final 0/5 | A tabela de dias do docs/01 §5 (12/11) já divergiu do real: os sorteios da Mega caíram em qua/sex/dom/ter (docs/00 §61). **Proposta:** a página publica só o bloco dinâmico (próximo concurso + últimos sorteios reais) e as regras de especiais/final 0-5 **após o V1**, sem tabela de dias da semana enquanto o V1 não confirmar. Se não atingir o volume mínimo, a página não publica e o bloco dinâmico vai para o hub. |
| X3 | Lighthouse | a11y ≥ 0,95 e SEO = 1 | Adotar o mais estrito de cada: **a11y = 1** e **SEO = 1** nas indexáveis. |
| X4 | Escape do `JsonLd` | só antes de anúncios | **Antecipar para a etapa B**: FAQ e copy entram no JSON-LD; custo baixo. |
| X5 | Auditoria factual (4A) | adm-design + op-logica | **adm-eng** faz o V1 (ordem do manager); o adm-design redige a partir do registro. |
| X6 | `editorialPublished` | flag manual por modalidade | **Publicação por página**, derivada da validação (fatos + volume + similaridade), não manual (D65). |

**Decisões do manager (2026-11-17):** X1–X6 **APROVADAS** e D63–D66 aceitas.

- **X1:** a autorização dos GETs da V1 só vale quando a Etapa 0 fechar e o manager liberar a etapa; o adm-eng pede essa liberação no momento. Regras da V1: 1 req/5 s, só hosts da allowlist e parada em 403/captcha.
- **X3:** a11y = 1 e SEO = 1. Se a nota oscilar por ruído do ambiente, mede-se em N execuções e vale a **mediana** (N e o desvio registrados no relatório do LHCI).
- **X6:** a publicação por página é **determinística** (derivada só do registro de fatos + volume + similaridade) e coberta por teste. Página sem fato verificado = 404 e fora do sitemap.

## 9. Etapa H — redução de JS (adm-eng, 2026-12-09)

**Medição do build atual (commit 06b4549, 16 rotas, gzip):**

| Rota | Total gzip (limite D67) | Código próprio (limite D67) |
|---|---|---|
| informativo (home) | 132,2 KB (140) | 0 KB (12) |
| informativo (hub, histórico, as 5 editoriais) | 135,9 KB (140) | 3,7 KB (12) |
| informativo (concurso) | 136,5 KB (140) | 4,3 KB (12) |
| institucionais | 132,2 KB (135) | 0 KB (6) |
| `/conferir` | 142,7 KB (160) | 10,5 KB (30) |
| `/[loteria]/conferir` | 146,2 KB (160) | 14,0 KB (30) |

Todas as rotas cumprem a D67, inclusive as 5 editoriais novas.

**Tentativas (medidas e revertidas):**

1. **`next/dynamic` no resultado da conferência** (`CheckerResult`, com pré-carregamento na 1ª dezena): o conferidor **subiu** de 146,2 para 147,0 KB. O runtime do carregamento tardio custa mais do que o componente, que divide `Ball`, `Card` e `format` com o resto da página.
2. **`next/dynamic` no andaime `VolanteBoard`** (D45, nunca renderizado nas 4 modalidades habilitadas): **subiu** para 147,4 KB, pelo mesmo motivo.

**Revisão dos `'use client'` (11 arquivos), todos justificados:**

| Arquivo | Por que precisa ser cliente |
|---|---|
| 2 × `error.tsx` | o Next exige que error boundaries sejam cliente |
| `BetBoard`, `NumberGrid`, `VolanteBoard`, `VolanteGrid`, `VolanteCell`, `ExtrasSelector`, `SeuJogoPanel` | volante e conferência interativos, 100% no navegador |
| `GameSelector` | rola a modalidade ativa para dentro da vista |
| `ContestNavGoto` | valida o "Ir para concurso" e anuncia o erro |

O chunk de 3,2 KB comum às rotas `[loteria]` é código do próprio Next, ligado ao `error.tsx` do segmento (fronteira de erro e not-found).

**Conclusão:**
- O first-load é dominado pelo piso do framework (cerca de 128 KB gzip, D67).
- O código próprio do portal soma de 0 a 4,3 KB no informativo e de 10,5 a 14 KB no conferidor.
- Nenhuma redução viável com ganho líquido: o código fica como está.
- Reavaliar a cada upgrade de Next/React. O `bundle:report` do CI barra regressões.
