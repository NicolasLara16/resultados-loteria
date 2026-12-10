# 21 — CDN/Cloudflare: cache, bypass, rate limit e WAF (etapa K)

> Responsável: **adm-eng** · 2026-11-23 · Fase 04, etapa K (docs/18 §4).
> **Só documentação.** Ainda não existe Cloudflare, domínio nem deploy, e nada disto foi aplicado. Base: docs/18 §2.1, §2.2 e §3.4; D21, D22, D56, D61 e D62; docs/06 §3.
> Princípio: a CDN **respeita os cabeçalhos da origem**. Nenhuma regra da CDN pode tornar cacheável o que a origem marcou como `private`/`no-store`, nem injetar script na página.

> **DECISÃO DO DONO (2026-12-10): CDN OBRIGATÓRIA — condição de go-live.** A publicação exige a CDN Cloudflare implantada conforme este docs/21, **2 réplicas do app** e a **repetição de L2, L3 e L5 na VPS arm64 atrás da CDN**, com resultado registrado contra as metas de docs/18 §2.7. Sem a CDN o site **não sustenta as metas de carga** (docs/20 §7, execução única de 2026-12-09, 1 núcleo: L1/L2/L5 **FALHAM** — HTML cacheado satura em ~260-400 rps e o conferidor em ~88 rps/núcleo). A publicação/deploy continua dependendo de **decisão explícita do dono**; nada é publicado agora. Checklist consolidado na §9. Registrada como **D72** em docs/00.

## 1. Pré-requisitos (antes de ligar o proxy)

1. **DNS com proxy** (nuvem laranja) só no host canônico, o mesmo de `SITE_URL` (D62). `www` → apex (ou o inverso) por **Redirect Rule 301** na própria CDN.
2. **SSL/TLS: Full (strict).** Certificado válido na origem: Let's Encrypt do Coolify ou certificado de origem da Cloudflare. "Flexible" nunca: ele cria HTTP entre a CDN e a origem.
3. **Origem fechada para a internet:** o firewall da VPS (NSG da Oracle + host) libera 80/443 **só para as faixas de IP da Cloudflare** (ou usa Cloudflare Tunnel, sem porta pública). Sem isso, um atacante contorna a CDN e o WAF batendo direto na origem.
4. **IP real do visitante:** o Traefik confia em `CF-Connecting-IP` **apenas** quando a conexão vem das faixas da Cloudflare. O rate limit da origem (docs/06 §3.1) usa esse IP.
5. **HSTS** em um lugar só, na origem ou na CDN (sem duplicar). Comece com `max-age` curto e só depois suba e avalie `preload`.

## 2. Recursos da Cloudflare que ficam DESLIGADOS

Todos injetam script ou reescrevem o HTML. Isso quebra a CSP com nonce do conferidor (D21) e a regra de "nenhum script de terceiros e nenhum analytics" desta fase.

| Recurso | Estado | Motivo |
|---|---|---|
| Rocket Loader | **desligado** | reescreve `<script>` e quebra o nonce e o `strict-dynamic` |
| Email Address Obfuscation | **desligado** | injeta script |
| Web Analytics (injeção automática do beacon) / Zaraz | **desligado** | analytics e terceiros proibidos nesta fase |
| Mirage / Polish / Image Resizing | desligado | não há imagens raster (`images.unoptimized`, D67) |
| Auto Minify / HTML rewrite | desligado | altera o HTML assinado pelo nonce |
| Bot Fight Mode (desafio JS automático) | **desligado** | desafia crawlers e o healthcheck; usar só regras de WAF explícitas (§5) |
| Always Online | desligado | serviria HTML velho sem o aviso de desatualização (D55) |

**Critério de aceite:** o HTML servido pela CDN é byte a byte o da origem. Não pode haver `cdn-cgi/`, `beacon`, `rocket-loader` nem script novo (§7).

## 3. Regras de cache (Cache Rules, em ordem)

| # | Expressão (Cache Rules) | Ação | Por quê |
|---|---|---|---|
| C1 | caminho casa `^/([a-z0-9-]+/)?conferir/?$` | **Bypass cache** | **D61:** o HTML de ferramentas tem nonce de CSP por resposta. Cacheá-lo tornaria o nonce público e fixo e anularia a CSP. A origem já manda `no-store` |
| C2 | `/api/health` | **Bypass cache** | healthcheck tem de refletir a origem (D55) |
| C3 | começa com `/api/` | **Elegível, respeitar a origem** | a API manda `Cache-Control` por estado: `no-store` em `stale`/`unavailable`, `max-age=60` em `ok` (docs/09 §3.3) |
| C4 | começa com `/_next/static/` | **Elegível, Edge TTL 1 ano, Browser TTL respeitar** | arquivos com hash, `immutable` |
| C5 | HTML informativo: `/`, `/<slug>`, `/<slug>/concurso/*`, `/<slug>/historico`, `/<slug>/historico/pagina/*`, páginas editoriais, institucionais, `/sitemap.xml`, `/sitemap/*`, `/robots.txt`, ícones e `opengraph-image` | **Elegível ("Eligible for cache")**, Edge TTL = **"Use cache-control header if present"**, Browser TTL = **respeitar a origem** | o ISR emite `s-maxage=<revalidate>, stale-while-revalidate` (60 s hubs/home/histórico p.1, 600 s concurso, 3600 s demais, D56). A CDN nunca guarda por mais tempo que a origem |
| C6 | qualquer outra rota | padrão da Cloudflare (não cacheia HTML) | falha segura |

**Chave de cache:**
- Nas regras C4 e C5, **ignorar a query string**. Nenhuma rota informativa depende de query; o `?concurso=` só existe no conferidor, que é bypass. Sem isso, `?x=<aleatório>` geraria uma entrada nova por request e furaria o cache contra a origem (*cache busting*).
- Na C3 a query **conta**: a API não usa query hoje, mas se usar, ela precisa estar na chave.
- **Nunca** incluir cookies nem cabeçalhos de dispositivo/UA na chave: o HTML não varia por eles (D66, laterais só em CSS).

**Cache Deception Armor:** ligado. Impede servir HTML cacheado sob URL com extensão de arquivo (`/mega-sena/conferir/x.css`).

**Nunca cachear**, independentemente das regras:
- resposta com `Set-Cookie` (o portal não define cookies);
- resposta com `Cache-Control: private` ou `no-store`;
- respostas 5xx;
- qualquer método diferente de GET/HEAD.

## 4. Invalidação (D61)

- **Por tempo, sem purge automático.** O atraso máximo de um concurso novo na tela é: polling do worker (≤ 10 min na janela) + `revalidate` (60 s) + Edge TTL (o mesmo `s-maxage`). Na prática, ~2 min depois da gravação.
- **Sem token da Cloudflare no servidor** e sem endpoint de purge (D22/D61). Purge por API só com decisão futura do usuário (credencial nova + host novo na allowlist de saída).
- **Purge manual de incidente:** pelo painel, **por URL** (não "purge everything"), para corrigir algo publicado errado. Fica registrado no log de operação.

## 5. WAF e rate limit

**Regras de WAF personalizadas (em ordem):**

| # | Expressão | Ação | Por quê |
|---|---|---|---|
| W1 | método ∉ {GET, HEAD} | **Block** | o site não tem nenhuma rota de escrita (nem ingestão, D22) |
| W2 | `http.host` ≠ host canônico | **Block** | reforça a D62 (Host header) |
| W3 | caminho em `/.env`, `/.git`, `/wp-*`, `/xmlrpc.php`, `/admin*`, `/cdn-cgi/` de terceiros | **Block** | varredura comum, sem rota legítima |
| W4 | caminho começa com `/api/` e `cf.threat_score` alto | **Managed Challenge** | só a API; HTML segue livre para crawlers |

- **Managed Rules (gratuitas):** ligadas no modo padrão. Revisar falsos positivos nas rotas `/api/resultados/*` antes de passar para Block.
- **Rate limiting (regras da Cloudflare; o plano gratuito tem 1 regra):**
  - **R1:** `/api/*` e `/*/conferir` → **60 req/min por IP**. Ao estourar, **Block por 10 min** (resposta 429).
  - O HTML informativo cacheado fica **sem** limite: o custo dele é da CDN, e isso não prejudica crawlers.
  - Se houver mais regras disponíveis, separar `/api/*` (60/min) de `/*/conferir` (120/min). O conferidor é renderizado por request, e é o caminho caro (docs/18 §2.7 R1).
- **Na origem:** o rate limit do Traefik em `/api/*` (docs/06 §3.1) continua como segunda camada, com o IP real de §1.4.
- **Na origem SEM CDN (M-2 do docs/13, 2026-12-09; fecho reauditoria ffe200d):** a aplicação tem rate limit em memória próprio (`src/lib/security/rate-limit.ts`, conectado em `src/proxy.ts`): **janela fixa por identificador**, 60 req/min por IP por padrão para `/api/` **e** para o conferidor (`/conferir` e `/[loteria]/conferir`), 429 com `Retry-After` **e os mesmos securityHeaders/CSP da classe da rota**; configurável por env (`RATE_LIMIT_API_PER_MINUTE`, `RATE_LIMIT_CONFERIR_PER_MINUTE`; inválido/ausente = padrão conservador 60). O IP só vem de proxy confiável (**`TRUST_PROXY=1`** — com Traefik na frente, definir; sem isso NÃO se confia em `x-forwarded-for` e todos os clientes dividem um único balde anônimo). **Condição de go-live do `TRUST_PROXY=1`:** a borda precisa **sobrescrever/remover** o `x-forwarded-for` do cliente (injetando o IP real) e **impedir acesso direto à origem** — se a origem for alcançável sem a borda, um cliente pode spoofar o header. Páginas informativas **nunca** são limitadas (custo delas é de cache). Varredura periódica descarta janelas expiradas e o **teto de entradas é real** (`MAX_ENTRIES`): IDs novos com o teto cheio dividem um balde de overflow (clientes já registrados continuam contados) — a memória não cresce indefinidamente. **Nada é logado** — nem IP bruto, nem aposta (docs/04). **É defesa em PROFUNDIDADE**: quando a CDN existir, o R1 (§5 acima) continua obrigatório e esta camada fica como fallback. A classificação da rota é **normalizada** (lowercase, decode seguro, barras colapsadas, barra final removida; obfuscação/traversal → classe mais restritiva) para que variantes (`/Conferir`, `/API/`, `%63onferir`, `%2e`) não escapem do limite.

## 6. Cabeçalhos

- Os cabeçalhos de segurança vêm da origem (`src/proxy.ts`, D21) e passam **intactos**. Nenhuma Transform Rule remove ou reescreve `Content-Security-Policy`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` ou `X-Content-Type-Options`.
- A Cloudflare pode **acrescentar** `cf-cache-status`, `cf-ray` e `server`, mas não pode remover nada.
- Brotli/gzip de borda: ligado. O orçamento da D67 é medido em gzip.

## 7. Checklist de verificação (quando a CDN existir)

1. `curl -sI https://<dominio>/mega-sena` duas vezes: `cf-cache-status: HIT` na 2ª, com `cache-control` igual ao da origem.
2. `curl -sI https://<dominio>/mega-sena/conferir` duas vezes: `cf-cache-status: BYPASS` ou `DYNAMIC`, e o **nonce da CSP diferente** entre as respostas.
3. `curl -sI https://<dominio>/api/health`: `BYPASS` e `no-store`.
4. `curl -s https://<dominio>/mega-sena?x=$RANDOM`: `HIT` (a query é ignorada na chave).
5. HTML sem `cdn-cgi`, `beacon` ou `rocket` (`grep -c` = 0). O E2E de CSP e o sentinela de aposta rodam **contra o domínio**.
6. `curl -X POST https://<dominio>/`: 403 (W1). `curl -H 'Host: outro' https://<ip-da-origem>`: sem resposta (origem fechada, §1.3).
7. 61 requisições/min em `/api/resultados/...` a partir de um IP: 429 a partir da 61ª (R1).
8. `SITE_URL` × domínio: canonical, sitemap e `og:url` absolutos no host canônico (D62).

## 8. Pendências

- Contratar e configurar a Cloudflare, o domínio e o firewall da VPS: **fora de escopo** (sem deploy, sem VPS).
- **P1:** acesso da VPS à CAIXA continua pendente (docs/17 §6).
- **P-CSP:** endurecer a CSP informativa antes de anúncios, sem nonce, para não quebrar o cache (docs/18 §2.1).
- **Revisão do auditor-seg** desta configuração antes de ativá-la (docs/18 §4 etapa K).

## 9. Checklist de go-live (consolidado; D72 — decisão do dono, 2026-12-10)

Nada é publicado sem o gate de dono (item 7). Números conferidos em docs/18, docs/20 e docs/21 (nada inventado).

- [ ] **1. CDN + réplicas + carga:** Cloudflare implantada conforme docs/21 (§1-§6) e **2 réplicas do app**; repetir **L2, L3 e L5** (docs/20 §3) **na VPS arm64, atrás da CDN** (gerador fora da VPS) e registrar o resultado **vs. docs/18 §2.7** — hoje, sem CDN, L1/L2/L5 falham (docs/20 §7: ~260-400 rps no HTML cacheado; conferidor ~88 rps/núcleo, teto prático 50-85 rps com p95 < 1 s).
- [ ] **2. Borda:** HSTS **provado no header final** (§1.5: um lugar só, sem duplicar); política de cache conforme **D61** (HTML de ferramentas **nunca** cacheado — bypass; informativo ISR `s-maxage` respeitado); **Host/SITE_URL** obrigatório e canônico (D62); **WAF e rate limit na borda** (R1: 60 req/min por IP em `/api/*` e no conferidor; docs/21 §5); **`TRUST_PROXY=1` só se** a borda sobrescrever/remover o `x-forwarded-for` do cliente **e** a origem não for alcançável direto (§5; firewall da VPS fechado para as faixas da CDN, §1.3); `ADS_DEBUG_LAYOUT` e `ADS_DEBUG_E2E_BUILD` **nunca** presentes no ambiente de deploy (M-1, D66); **`SITE_ENV` VAZIO (= produção)** — nunca em `staging` no go-live (E2/D21: staging noindex + robots Disallow + sitemap 404).
- [ ] **3. Orçamento de bundle (D67):** meta H de 90 KB **substituída pela D67** — 140/12 KB gzip no informativo, 135/6 KB no institucional e 160/30 KB no conferidor (total/código próprio, docs/18 §3.1 da Fase 04); manter o `bundle:report` **16/16** verde no CI (barra regressões a cada upgrade de Next/React).
- [ ] **4. Backlog técnico pós-lançamento:** enxugar HTML/RSC **começando pelo hub da Lotomania** (maior TBT mobile isolado, ~280 ms vs ~175 ms da Mega, até ~550 ms sob CPU concorrente; perf mobile **0,94** = dentro da meta 0,90, mas primeiro candidato — docs/20 §7.1/§7.2).
- [ ] **5. Anúncios inativos (D66):** ativação é fase FUTURA e exige nova aprovação (P-CSP sem `'unsafe-inline'` na informativa, P-legal/CMP e auditor-seg); proibido em `(ferramentas)`, institucionais e conferidor.
- [ ] **6. Operacional já documentado:** volume `.data` **fora do repositório** com backup periódico; `SITE_URL` de origem válida (D62, assert em produção); cron/`tick --all` ou daemon (`ingest-worker`, docs/17 §6); dependências com **`npm run audit:gate` verde** (D25: overrides `cross-spawn`/`ws` revisados a cada upgrade; allowlist vazia).
- [ ] **7. Gate de dono:** publicação **só** após decisão EXPLÍCITA do dono (nada é publicado automaticamente por qualquer checklist verde).

## 10. Homologação (SITE_ENV=staging) — Fase 05, item E2 (2026-12-10)

Modo de homologação por **RUNTIME**: a única env nova é `SITE_ENV` (valores: `staging` | `production` | ausente). O **MESMO build** atende produção e homologação — nada de indexação é decidido no build (páginas estáticas/ISR são geradas nele); tudo mora no proxy/headers e vale por resposta.

| Aspecto | `SITE_ENV` ausente/`production` (padrão atual) | `SITE_ENV=staging` |
|---|---|---|
| `X-Robots-Tag` | **ausente** | `noindex, nofollow, noarchive` em **TODAS** as respostas (3 classes de rota + 429), via `securityHeaders` (`src/lib/security/headers.ts`) |
| `/robots.txt` | indexável (`Allow: /`, `Disallow: /api/`, linha `Sitemap`) | `Disallow: /` e **SEM** `Sitemap` (servido pelo proxy, `no-store`) |
| `/sitemap.xml` | sitemap completo (ISR 3600) | **404** (servido pelo proxy) |
| `canonical` | `SITE_URL` (D62) | **intacto** — continua `SITE_URL` |
| `<meta name="robots">` | — | **não aplicado**: meta vive no HTML/ISR (decidido no build) e quebraria o invariante "mesmo build"; o `X-Robots-Tag` cobre toda resposta com o mesmo efeito |

Notas operacionais:

- O header `X-Robots-Tag` é a proteção primária (vale para HTML, JSON e até 429); robots/sitemap são defesa em profundidade.
- Páginas pré-renderizadas/ISR carregam o `canonical` do **build** até a revalidação (o HTML é gerado com a `SITE_URL` do build). Em uma execução de staging real, construa a imagem com a `SITE_URL` de staging (build-arg existente) — ou aceite o canonical do build até o primeiro revalidate. O `X-Robots-Tag`/`robots.txt` protegem a indexação independentemente disso.
- Em staging, `/robots.txt` e `/sitemap.xml` saem com `Cache-Control: no-store` — a CDN (quando existir) não deve cachear nada de homologação; ideal é o subdomínio de staging ficar **fora** das Cache Rules (C5) e, se possível, atrás de acesso restrito na borda.
- Em produção `SITE_ENV` **não existe no ambiente** — testes provam os dois modos (unitários em `src/lib/site-env.test.ts` + `headers.test.ts`; E2E em `tests/e2e/homologacao.spec.ts`, um servidor auxiliar por modo).
- Segurança: `SITE_ENV` é público por natureza (header visível); nunca colocar segredos nessa env nem usá-la para outra finalidade.
