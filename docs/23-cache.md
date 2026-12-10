# 23 — Cache: matriz por tipo de resposta (Fase 05, E4)

> Responsável: **op-logica** · 2026-12-10 · Base conferida NO CÓDIGO em HEAD pós-`52d7c7c` (Fase 05 onda 1): `next.config.ts`, `src/lib/security/headers.ts`, `src/proxy.ts`, rotas de `(informativo)`/`(ferramentas)`/`api`, docs/18 §2.1-§2.5 (D56/D61), docs/21 §3 (Cache Rules).
> Princípio (D61): o HTML de **ferramentas** (nonce por resposta) **nunca** é cacheado em NENHUMA camada; o informativo é cacheável por tempo curto (ISR); a origem **nunca** consulta a fonte oficial no caminho de request (D22/P3) — o dado novo chega só pelo worker (docs/17).

## 1. Matriz por tipo

| Tipo / rota | Fonte no código (arquivo:campo) | Header emitido pela origem | Regra Cloudflare (docs/21 §3) | Invalidação após novo resultado | Tempo máximo até o usuário ver |
|---|---|---|---|---|---|
| Home `/` (ISR) | `(informativo)/page.tsx`: `export const revalidate = 60` | ISR: `s-maxage=60, stale-while-revalidate` (emissão do Next; sem header manual) | Respeitar a origem; Edge TTL ≤ 60 s | **Tempo**: regeneração a cada 60 s (sem endpoint, D22/D56) | polling ≤ 10 min + 60 s ISR + ≤ 60 s edge ≈ **≤ 12 min** |
| Hub `/[loteria]` (ISR) | idem, `revalidate = 60` | idem | idem | idem | idem |
| Histórico p.1 `/[loteria]/historico` (ISR) | idem, `revalidate = 60` | idem | idem | idem | idem |
| Concurso `/[loteria]/concurso/[n]` (ISR) | page: `export const revalidate = 600` + `dynamicParams = true` (pré-render só de snapshots existentes) | `s-maxage=600, stale-while-revalidate` | Respeitar a origem; Edge TTL ≤ 600 s | Tempo: 600 s (cobre `parcial → completo`) | ≈ polling + 600 s + edge |
| Histórico p.≥2 `/[loteria]/historico/pagina/[n]` (ISR) | page: `export const revalidate = 3600` | `s-maxage=3600` | Respeitar; não indexável (D57) | Tempo: 3600 s | ≤ ~1 h (conteúdo antigo, menos crítico) |
| Editoriais `/[loteria]/{como-jogar,como-conferir,regras-e-premiacao,perguntas-frequentes}` | pages **sem `export const revalidate` explícito** → estáticos por build (só mudam com novo deploy; não dependem de snapshot, D65) | estático (sem `s-maxage` próprio; `Cache-Control` não é emitido pela origem p/ HTML estático em standalone) | Respeitar a origem; HTML sem `s-maxage` → cuidado com "Cache Everything" (**proibido**, docs/21 §3) | **Só novo deploy** (copy muda por release) | até o próximo deploy |
| Calendário `/[loteria]/calendario-de-sorteios` (ISR) | page: `export const revalidate = 600` + `generateStaticParams() = []` + `dynamicParams = true` (depende do snapshot/`nextDrawDate`, docs/18 §8.1) | `s-maxage=600, stale-while-revalidate` | Respeitar; Edge TTL ≤ 600 s | Tempo: 600 s (data de próximo sorteio **não fica presa** ao release) | ≈ polling + 600 s + edge |
| Institucionais `/sobre`, `/politica-de-privacidade`, `/termos-de-uso`, `/contato` | sem `revalidate` explícito → estáticos por build | idem | idem | Só novo deploy | — |
| **Conferidor `/conferir` e `/[loteria]/conferir`** | `src/lib/security/headers.ts` (classe ferramentas): **`Cache-Control: no-store`** + CSP com nonce por resposta (D21/D61); `src/proxy.ts` aplica | **`no-store`** (dinâmico por request) | **BYPASS** (nunca cachear: o nonce é por resposta) | n/a (sempre do snapshot vivo) | 0 (lê o snapshot por request) |
| **API `/api/resultados/[loteria]/[numero]`** | `route.ts` `cacheControlFor`: completo **verificado** → `public, max-age=3600, s-maxage=86400`; `ultimo` → `public, max-age=60, s-maxage=120`; parcial → `public, max-age=60, s-maxage=60`; not-found/params → `public, max-age=60` (invalid-contest/not-found → **`no-store`**) | como à esquerda (header manual na rota) | Respeitar a origem; **nunca sobrescrever `no-store`** | O `max-age` do navegador/edge expira sozinho (o dado é imutável quando completo+verificado) | ≤ 60 s (parcial/ultimo) |
| **API `/api/health`** | `route.ts`: **`Cache-Control: no-store`** (memo de 5 s em processo) | `no-store` | **BYPASS** (docs/21 §6.1) | n/a | 0 |
| Sitemap `/sitemap.xml` | `sitemap.ts`: `export const revalidate = 3600` | `s-maxage=3600` | Respeitar | Tempo: 3600 s | ≤ ~1 h |
| robots `/robots.txt` | `robots.ts`: sem `revalidate` explícito (estático por build) | estático | Respeitar | Só novo deploy | — |
| `_next/static/**` (JS/CSS com hash) | Next por build (arquivos com hash no nome) | **`immutable`, max-age longo** (emissão do Next) | Cache longo na borda | Nunca (hash muda por release) | — |
| Fontes (`next/font`, self-hosted) | servidas por `_next/static` | `immutable` (mesmo caso acima) | Cache longo | Nunca (hash por release) | — |
| Imagens OG (`opengraph-image`) | estáticas por modalidade, pré-renderizadas no build (D60) | estático com hash | Cache longo | Nunca (muda por release) | — |
| 404/not-found | classe informativa (headers comuns) | ISR/default | Respeitar | — | — |
| **Qualquer resposta de erro 429** (rate limit, `src/lib/security/rate-limit.ts`) | `rateLimitedResponse`: `no-store` + `Retry-After` + headers da classe | **`no-store`** | Respeitar (nunca cachear erro) | n/a | 0 |

## 2. Como a invalidação ocorre (sem endpoint, D22/D56)

1. O `ingest-worker` (docs/17) grava o novo `Draw` no volume (`DATA_DIR`) de forma atômica sob lock (D23).
2. **Nada chama a origem**: as páginas regeneram **por tempo** (`revalidate` 60/600/3600). A próxima visita após o `revalidate` re-renderiza **lendo o JSON novo do volume** (cache em memória do service invalida por `mtime`+sha256).
3. O usuário vê o resultado novo em: **polling do worker (≤ 10 min na janela) + `revalidate` da rota + Edge TTL da CDN** — pior caso home/hub ≈ **12 min** (docs/17 §2.5), concurso ≈ 11 min + edge.
4. Não existe endpoint de revalidação/purge (D22); purge manual na CDN é manual e fora do app (docs/21 §4).
5. **Decisão E1 (adm-eng, 2026-12-10):** `experimental.isrFlushToDisk: false` em `next.config.ts` — com o rootfs `read_only` do container, a regeneração ISR fica **só no cache em memória de cada réplica** (50 MB padrão) e nada é gravado em `.next/server/app`; o HTML do build segue lido do disco. Verificado no standalone: `STALE` → `HIT` após o `revalidate`, 0 arquivos alterados e 0 erros no log.

## 3. A origem nunca consulta a fonte oficial por request

- `src/data/service.ts` e as páginas leem **apenas** o volume local (`DATA_DIR`); a CAIXA/fallbacks são alcançados **exclusivamente** pelo worker via `scripts/ingest.ts` (D22, D52; allowlist fixa `src/data/sources/hosts.ts`).
- **Invariantes testadas**: sem `fetch` no caminho de request dos dados (docs/18 §3.5); o teste de varredura de fixtures confirma que páginas não tocam rede.
- **Conferidor (SSR por request, D21)**: `src/app/(ferramentas)/[loteria]/conferir/page.tsx:59-63` lê o Draw **direto do `DrawService` no SSR** (`getLatest` para o último ou `getByNumber` via query `?concurso=N` — leitura do volume, `no-store` + nonce por resposta). **Nenhum componente cliente faz `fetch` para a API** — a troca de concurso acontece por **query param / SSR** (`?concurso=N` gera uma nova página do servidor). A API `/api/resultados/[mod]/[n]` é uma **rota pública de leitura para uso externo/CDN** (docs/09 §3), não usada pela UI do conferidor. Nenhuma consulta à fonte oficial em nenhum caminho.

## 4. Divergência docs × código registrada

- **`/calendario-de-sorteios`:** docs/18 §8.1 previa 600; o código (`calendario-de-sorteios/page.tsx`) usa `revalidate = 600` + `generateStaticParams() = []` + `dynamicParams = true` por depender do snapshot/`nextDrawDate` — **CORRETO e conforme** (a versão anterior desta doc classificava como estático por build, errado; corrigido na reauditoria do auditor-seg, docs/13 "Fase 05 - onda 1"). As outras 4 editoriais (`como-jogar`, `como-conferir`, `regras-e-premiacao`, `perguntas-frequentes`) seguem sem `revalidate` explícito (estáticas por build, não dependem de snapshot — D65); institucionais idem.
- **`robots.txt`:** sem `revalidate` explícito (estático); docs/18 §1.4 não fixa TTL — ok, mas conferir na homologação.

## 5. Verificações (curl -I) que o dono/QA roda na homologação

```sh
# 1. HTML informativo cacheado (2×): 2ª resposta com HIT da CDN e s-maxage da origem
curl -sI https://<dominio>/mega-sena | findstr /i "cache-control cf-cache-status age"
curl -sI https://<dominio>/mega-sena

# 2. Conferidor NUNCA cacheado + nonce diferente entre respostas (D61):
curl -sI https://<dominio>/mega-sena/conferir   # cf-cache-status: BYPASS/DYNAMIC; no-store
curl -s https://<dominio>/mega-sena/conferir | findstr "nonce"  # nonce difere entre 2 chamadas

# 3. API por estado:
curl -sI https://<dominio>/api/resultados/megasena/3084      # completo+verificado: max-age=3600, s-maxage=86400
curl -sI https://<dominio>/api/resultados/megasena/ultimo    # max-age=60, s-maxage=120
curl -sI https://<dominio>/api/health                        # no-store, BYPASS

# 4. Estáticos imutáveis:
curl -sI https://<dominio>/_next/static/<chunk>.js           # immutable

# 5. Query não afeta a chave (ISR):
curl -sI "https://<dominio>/mega-sena?x=123"                 # mesmo cache/`HIT`
```

> Em Windows os exemplos usam `findstr`; em Linux/macOS trocar por `grep -i`. A 1ª execução pode dar `MISS` — repetir.
