# 06 — Estrutura do Repositório, Docker e Coolify

> Responsável: adm-eng · Status: rascunho v2 (2026-11-11), com D21–D24 e os requisitos do [docs/08](08-revisao-seguranca-ciclo0.md) · Base: [00 Arquitetura](00-arquitetura.md) (decisões §11) e [03 Plano do front-end](03-plano-frontend.md) (pastas de UI)
> Apenas descrição. Nenhum arquivo de código ou configuração é criado nesta fase.

## 1. Árvore de diretórios proposta

```
.
├── docs/                         # planejamento (00–06) e ADRs futuros (docs/adr/NNN-*.md)
├── src/
│   ├── app/                      # Next.js App Router. SEM app/layout.tsx comum (D21)
│   │   ├── (informativo)/        # ROOT LAYOUT 1: páginas de conteúdo (únicas que podem ter anúncios, a partir do gate do C5)
│   │   │   ├── layout.tsx        # <html>/<body>, Header/Footer, ponto de inserção AdSense/CMP (inativo)
│   │   │   ├── page.tsx          # home
│   │   │   ├── [loteria]/
│   │   │   │   ├── page.tsx                    # último concurso
│   │   │   │   ├── concurso/[numero]/page.tsx
│   │   │   │   ├── historico/page.tsx
│   │   │   │   └── historico/pagina/[n]/page.tsx
│   │   │   ├── sobre/ · politica-de-privacidade/ · termos-de-uso/ · contato/   (page.tsx)
│   │   │   └── not-found.tsx
│   │   ├── (ferramentas)/        # ROOT LAYOUT 2: conferidor, zero terceiros, CSP com nonce, no-store
│   │   │   ├── layout.tsx        # <html>/<body> próprios; NUNCA importa components/ads nem analytics
│   │   │   ├── conferir/page.tsx               # seleção de modalidade (links <a href>)
│   │   │   ├── [loteria]/conferir/page.tsx     # dinâmico + <Conferidor/> client
│   │   │   └── not-found.tsx
│   │   ├── api/                  # sem layout; CSP da classe API
│   │   │   ├── health/route.ts
│   │   │   └── resultados/[loteria]/[numero]/route.ts   # GET somente leitura (allowlist + inteiro em faixa)
│   │   │                         # NÃO existe api/internal/* (D22)
│   │   ├── sitemap.ts
│   │   └── robots.ts
│   ├── lotteries/                # DOMÍNIO — sem dependência de React/Next
│   │   ├── core/
│   │   │   ├── types.ts          # Draw, Bet, LotteryRules, LotteryModule
│   │   │   ├── combinatorics.ts  # C(n,k), desdobramento por faixa
│   │   │   ├── parse-bets.ts     # parser de apostas em lote
│   │   │   └── registry.ts       # getLottery(slug), listEnabled()
│   │   ├── megasena/
│   │   │   ├── index.ts          # LotteryModule da Mega-Sena
│   │   │   ├── rules.ts          # validateBet / checkBet (puro, roda no cliente)
│   │   │   ├── schema.ts         # Zod do payload oficial
│   │   │   ├── adapter.ts        # payload CAIXA → Draw
│   │   │   └── __tests__/        # casos reais + propriedades + fixtures/*.json (com URL de origem)
│   │   └── lotofacil/ …          # mesma forma, uma pasta por modalidade
│   ├── data/                     # SERVIDOR — nunca importado por Client Components
│   │   ├── repository.ts         # interface DrawRepository + impl. JSON em DATA_DIR
│   │   ├── sources/caixa.ts      # cliente HTTP da CAIXA (timeouts, backoff, UA)
│   │   ├── sources/fallback.ts   # loteriascaixa-api → guidi (docs/01 §3), hosts fixos
│   │   ├── sources/xlsx.ts       # backfill pelo XLSX oficial (docs/01 §2)
│   │   ├── reconcile.ts          # confirma o fallback contra a CAIXA (verifiedOfficial)
│   │   ├── lock.ts               # um escritor por modalidade (D23)
│   │   └── ingest.ts             # orquestra fetch → validação → lock → gravação atômica + manifesto sha256 (sem revalidateTag, D24)
│   ├── components/
│   │   ├── ui/                   # primitivos do design system (docs/02)
│   │   ├── lottery/              # Bola, Volante, TabelaRateio, CardResultado
│   │   ├── conferidor/           # Client Components do conferidor (BetBoard, BatchChecker)
│   │   ├── layout/               # Header, Footer, SkipLink, Container (docs/03)
│   │   └── ads/                  # AdSlot com altura reservada (inativo até C5+; proibido em /conferir)
│   ├── lib/                      # utilitários (datas America/Sao_Paulo, formatação BRL, seo/jsonld)
│   ├── proxy.ts                  # (Next 16: "middleware" virou "proxy") headers/CSP por CLASSE de rota, ver §1.1
│   └── styles/tokens.css, globals.css  # Tailwind v4 @theme + tokens do docs/02
├── scripts/
│   ├── ingest.ts                 # CLI (único caminho de ingestão, D22): --mod=… --latest|--backfill|--refresh|--reconcile
│   └── backup-data.sh
├── tests/
│   ├── e2e/                      # Playwright (fluxos, a11y, teste de privacidade de rede)
│   └── setup/
├── data/                         # VOLUME em produção (gitignored); local: dados de dev
│   └── megasena/draws.json       # + meta.json (manifesto: sha256, count, lastNumber, nextDrawDate, source, fetchedAt, schemaVersion) + .lock; sem commit em git (D16/D23)
├── public/                       # ícones, og-images, ads.txt (C5+)
├── Dockerfile
├── .dockerignore
├── .env.example                  # documenta as variáveis da §3.3, sem valores reais
├── .github/workflows/ci.yml
├── next.config.ts  tsconfig.json  eslint.config.mjs  vitest.config.ts  playwright.config.ts
└── package.json  package-lock.json  README.md
```

### Regras de fronteira (verificadas por lint: `eslint-plugin-boundaries` ou `no-restricted-imports`)
- `src/lotteries/**` não importa `next`, `react` nem `src/data/**`. É lógica pura e testável.
- `src/data/**` é server-only (`import 'server-only'`). Nunca vai para o bundle do cliente.
- `components/conferidor/**` só importa `lotteries/**` e `components/ui/**`. Não faz `fetch`, exceto o GET público de `/api/resultados`, e não usa Server Actions, `<form>` com submit, storage nem telemetria.
- `app/(ferramentas)/**` e `components/conferidor/**` **não podem** importar `components/ads/**`, módulos de analytics/CMP, nem `next/script` com `src` externo (D21).
- Links para `/conferir` e `/*/conferir`, e de lá para fora, são `<a href>` simples. Lint proíbe `next/link`, `router.push/replace` e prefetch com esse destino (D21).
- `src/data/sources/**` usa apenas constantes de host do próprio código. É proibido ler URL de env, query ou input (M1/B5).

### 1.1 Headers por classe de rota (`src/proxy.ts`, antigo `middleware.ts` no Next 16; detalhes em docs/00 D21)
| Classe | Rotas | Renderização | CSP | Outros headers |
|--------|-------|--------------|-----|----------------|
| ferramentas | `/conferir`, `/[loteria]/conferir` | dinâmica | **enforced** com nonce por resposta: `script-src 'self' 'nonce-{n}' 'strict-dynamic'`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `frame-src 'none'`, `frame-ancestors 'none'`, sem reporte externo | `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `Permissions-Policy` restrita, `X-Content-Type-Options: nosniff` |
| informativo | demais páginas | ISR | base **enforced** (`'self'` + `'unsafe-inline'` só em `script-src`, risco aceito em D21); hosts de AdSense/CMP só em `Content-Security-Policy-Report-Only` até o gate de anúncios | HSTS (após inventário), `Referrer-Policy: strict-origin-when-cross-origin`, `nosniff`, `frame-ancestors 'none'` |
| api | `/api/*` | dinâmica/cache | `default-src 'none'; frame-ancestors 'none'` | `nosniff`; `/api/resultados` com `Cache-Control: public, s-maxage`; rate limit no Traefik |

Os headers são verificados na **resposta final atrás do proxy** (gate do C0).
- Adicionar modalidade = criar `src/lotteries/<id>/` e registrá-la em `registry.ts`.

## 2. Docker (descrição)

**Dockerfile multi-stage** (base `node:22-alpine` multi-arch; a VPS Oracle Ampere é arm64):
1. `deps`: `npm ci`, com cache do npm.
2. `build`: copia o código e roda `npm run build` com `output: 'standalone'`. Testes rodam no CI, não no build da imagem.
3. `runner`: copia `.next/standalone`, `.next/static` e `public`. Roda como usuário `node` (não-root), com `NODE_ENV=production`, `PORT=3000` e `HOSTNAME=0.0.0.0` **dentro do container**. A porta 3000 não é publicada no host; só a rede interna do proxy a alcança (M5). `HEALTHCHECK` chama `wget -qO- http://127.0.0.1:3000/api/health`. `CMD ["node","server.js"]`.
   - A CLI de ingestão (`scripts/ingest.ts`) é compilada no build para `dist/cli/` (D26), com uma guarda que exige exit 64 do JS compilado. O worker `ingest-worker` (§3.2) usa a mesma imagem.
- `.dockerignore`: `node_modules`, `.next`, `data/`, `.git`, `tests/`, `docs/`, `.env*`.
- Imagem alvo < 200 MB. Sem segredos em camadas. Base com **versão e digest** fixados (docs/04 §6, B6).
- Em produção: rootfs somente leitura, volumes graváveis **só** em `/app/data` e `/app/.next/cache` (ISR), sem `privileged` nem socket Docker, e limites de CPU/memória/pids. A evidência (UID efetivo, `docker inspect` com ReadonlyRootfs, mounts e limites) é um critério de aceite do C0 (M5).
- Cadeia de suprimentos (B6): `npm ci` com lockfile versionado, `npm audit` no CI, revisão de pacotes novos e de scripts de instalação, sem `audit fix` nem atualização automática sem revisão.
- Local: `docker build -t loterias . && docker run -p 3000:3000 -v $PWD/data:/app/data loterias`.

## 3. Coolify (descrição)

### 3.1 Recurso
- **Application** com fonte Git (repositório e branch `main`) e **Build Pack: Dockerfile**. O build roda na própria VPS. Porta interna do container: 3000, usada só pelo proxy (sem port mapping público; verificar binding no C0, M5).
- Domínio(s) com HTTPS automático (Let's Encrypt) pelo proxy do Coolify, e redirect `www` → apex (ou o inverso).
- Rate limit nas rotas públicas `/api/*` via middleware do proxy (Traefik) (docs/04 §5). Usa o IP real confiável (cabeçalhos só do proxy), não bloqueia o healthcheck interno e não deixa rota alternativa de bypass. Testado no C0 (M5). NSG da Oracle e firewall do host liberam só 80/443 e SSH por origem restrita.
- **Persistent Storage**: volume nomeado montado em `/app/data`, dono `node`, permissões 0750/0640 (D23). Mais um volume/tmpfs para `/app/.next/cache`.
- Healthcheck habilitado (usa o `HEALTHCHECK` da imagem ou `/api/health`).
- Deploy automático por webhook a cada push na `main`, só depois do CI verde (ou deploy manual nos primeiros ciclos).

### 3.2 Worker de ingestão `ingest-worker` (docs/17 §2.1, D52; A6, SEM deploy nesta fase)

**Recomendado: 2º serviço, mesma imagem.**

- **Serviço:** no mesmo projeto do Coolify, um recurso **`ingest-worker`** com a **mesma imagem/commit** da aplicação.
- **Comando:** override `node dist/cli/scripts/ingest.js daemon`.
- **Volume:** o **mesmo volume** em `/app/data`.
- **Rede:** **sem porta** e **sem domínio**.
- **Reinício:** `restart: unless-stopped`.
- **Réplicas:** **1 réplica** (os locks D23 impedem escrita dupla, mas 2 workers dobrariam os GETs à fonte).
- **Escopo:** por padrão, só as modalidades **habilitadas** (`listEnabled()`). `--all-data` inclui as desabilitadas com bloco de dados; `--lottery=<id>` restringe a uma.
- **Encerramento:** SIGTERM/SIGINT acordam o daemon na hora. A passada em curso termina (até ~5 s por GET, por causa do espaçamento) e o processo sai com 0. Configure **`stop_grace_period: 60s`** para não matar uma passada com várias modalidades no meio. Se isso acontecer, as gravações são atômicas e um lock órfão segue o procedimento de §3.4.
- **PID 1:** o node registra os próprios handlers de sinal, então não precisa de `init`/tini (não há processos filhos).
- **Limites:** 256 MB de memória e 0,25 CPU bastam. O processo usa timers simples e desregistra os listeners de sinal no fim.
- **Logs:** JSON no stdout (`ingest.tick`, `ingest.attempt`, `ingest.backoff`, `ingest.circuit`, `ingest.summary`). Sem segredos nem dados de aposta; erros truncados em 200 caracteres.

**Alternativa equivalente: Scheduled Task.** Se o Coolify só puder rodar tarefas agendadas:

| Tarefa | Cron | Comando |
|--------|------|---------|
| Tick do worker | `*/5 * * * *` | `node dist/cli/scripts/ingest.js tick --all` (o planejador decide o que venceu; backoff e circuito vivem no `status.json`) |
| Backup do volume | `30 4 * * *` | `scripts/backup-data.sh` (compacta `/app/data`, **criptografa**, envia para destino externo gratuito a definir, retém 14 cópias). Restore testado no C1 e no C5 (D23) |

**Nunca rode o daemon e o cron ao mesmo tempo.** Os locks evitam corrupção, mas a carga na fonte dobraria.

**Comandos locais:**
- `npm run ingest:tick`: uma passada.
- `npm run ingest:daemon`: laço.

Ambos compilam a CLI antes e usam `DATA_DIR` (padrão `./.data`). O backfill (D36) continua **suspenso**: o worker só faz bootstrap de 1 concurso e catch-up contíguo do próximo.

**Ingestão só por CLI no container (D22).** Não há endpoint HTTP de ingestão nem de revalidação. O worker roda com o mesmo usuário não-root. O lock da modalidade (D23) impede sobreposição.

**Quando todas as fontes bloqueiam (anti-bot):**
- O circuito de cada host fica `blocked` por 6 h e o `status.json` mostra `health: 'blocked'`.
- O `/api/health` reporta `failing` e `status: 'degraded'`.
- A UI (`UpdateStatus`) exibe "Fonte indisponível — exibindo o último resultado válido".
- O worker não tenta contornar (regra 7). A próxima tentativa espera o 1º host desbloquear. A operação deve investigar o acesso da VPS (P1).

### 3.3 Variáveis de ambiente
| Variável | Exemplo | Uso |
|----------|---------|-----|
| `SITE_URL` | `https://<dominio>` | canonical, sitemap, robots, JSON-LD e OG. **Obrigatória em produção (D62):** build-arg do Dockerfile (o build falha sem `https://`) e variável de runtime (o servidor recusa subir sem ela, `src/instrumentation.ts`). Só a origem, sem caminho; `http:` apenas em loopback (E2E/LHCI locais). Nunca derivada do `Host`. |
| `DATA_DIR` | `/app/data` | DrawRepository |
| `NEXT_PUBLIC_ADSENSE_CLIENT` | vazio até o gate de anúncios | AdSlot (ID público, não é segredo; só lido em `(informativo)`) |
| `BACKUP_*` | segredos do destino e da chave de criptografia do backup | só servidor, marcados como *secret* no Coolify |
| `TZ` | `America/Sao_Paulo` | datas e cron |

Hosts da CAIXA e dos fallbacks **não são configuráveis**: ficam fixos em código (M1/B5). `INGEST_TOKEN` e `REVALIDATE_SECRET` foram removidos (D22/D24). Segredos ficam só no Coolify (marcados como *secret*, acesso mínimo, rotação se expostos), nunca em Git, na imagem ou em `NEXT_PUBLIC_*`. O `.env.example` lista as chaves sem valores.

Endurecimento do Coolify e da VPS (2FA, cadastro público desativado, SSH só por chave, backups externos e criptografados da instância e dos volumes): seguir o docs/04 §6.

### 3.4 Operação
- **Rollback**: o Coolify mantém as imagens anteriores, e dá para fazer redeploy de um commit anterior.
- **Recursos**: a VPS Always Free (até 4 OCPU / 24 GB arm64) é mais que suficiente. Limitar memória do container (por exemplo, 512 MB) para isolar.
- **Monitoramento**: notificações do Coolify (falha de deploy/tarefa), `/api/health` com a idade do último concurso e um monitor externo gratuito de uptime opcional.
- **Lock órfão (procedimento operacional, reauditoria N1/veredito final)**: a ingestão NUNCA toma lock alheio automaticamente (fail-closed, docs/09 §4.4). Para remover um lock órfão: (1) **PARAR o timer/cron de ingestão (quiescência)** no Coolify — desativar a Scheduled Task da ingestão; (2) `node dist/cli/scripts/ingest.js unlock --lottery=megasena` para ver pid/host/idade/**token** de quem detém; (3) se o pid estiver VIVO no mesmo host, `unlock` RECUSA SEMPRE (código 64, sem exceção) — finalize o processo/container; (4) só então `unlock --force --expect-token=<token lido>`, que remove somente se o token conferido no arquivo movido bater (dois unlocks concorrentes: no máximo um remove; token divergente → código 5, nada removido); (5) reativar a Scheduled Task. Nenhum passo é automático.

## 4. Itens criados agora
Nenhum além dos documentos em `docs/`. A árvore de `src/` será criada no **C0**, após o aval do manager para o scaffold.

## 5. Fontes
- Next.js Route Groups (múltiplos root layouts): https://nextjs.org/docs/app/api-reference/file-conventions/route-groups · CSP: https://nextjs.org/docs/app/guides/content-security-policy
- Next.js self-hosting e standalone: https://nextjs.org/docs/app/guides/self-hosting · https://nextjs.org/docs/app/api-reference/config/next-config-js/output
- Coolify Dockerfile: https://coolify.io/docs/applications/build-packs/dockerfile · Volumes: https://coolify.io/docs/knowledge-base/persistent-storage · Cron: https://coolify.io/docs/knowledge-base/cron-syntax
- Oracle Cloud Free Tier (Ampere A1): https://www.oracle.com/cloud/free/
