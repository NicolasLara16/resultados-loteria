# 29 — Deploy no Coolify: manual do DONO (Fase 05, M2)

> Responsável: **op-logica** · 2026-12-10 · Para o DONO executar passo a passo. **Nada é automatizado**; auto-deploy DESLIGADO; sem push; sem publicar (D72). Base: `Dockerfile` (multi-stage, não-root, HEALTHCHECK, D68 multi-arch), `deploy/docker-compose.reference.yml` (E1), `.env.example`, docs/17 §6 (ingest daemon), docs/21 §9 (checklist D72), docs/23 (cache), docs/25 (backup), docs/26 (portabilidade).
> **NÃO tocar** em n8n/PostgreSQL ou qualquer serviço já rodando na VPS — verificar antes e depois (§2, §10). **Confirmar na documentação oficial da versão instalada (<https://coolify.io/docs>)** onde a tela/opção exata não estiver descrita aqui.

## 1. Pré-requisitos

- VPS Oracle com Coolify instalado e acessível (o dono já tem; **não alterar**).
- Domínio público **ou** endereço de homologação (docs/30).
- Acesso SSH ao host para comandos de verificação (restringido ao IP do dono).

## 2. Verificação prévia do estado da VPS (sem alterar nada)

Execute via SSH e **anote** os resultados — é o baseline para conferir depois que n8n/PostgreSQL continuam saudáveis:

```sh
# contêineres ativos e seus nomes/estados
docker ps --format '{{.Names}}\t{{.Status}}\t{{.Ports}}'

# RAM e CPU totais
free -h
nproc

# disco (o .data do portal vai para um volume nomeado, não o disco raiz)
df -h

# portas em uso (anotar as de n8n/PostgreSQL para NÃO conflitar)
ss -tlnp | grep LISTEN

# rede docker existente (anotar — a rede do portal é separada)
docker network ls
```

**Resultado esperado:** lista de contêineres incluindo Coolify, n8n, PostgreSQL (ou similar). **Se falhar:** sem SSH → verificar firewall do dono; Coolify não responde → verificar `docker logs coolify` — mas **não reinicie nada** sem entender o motivo.

## 3. Conectar o repositório Git ao Coolify (acesso mínimo)

1. No Coolify → **Sources** → adicionar **GitHub App** (recomendado) ou **Deploy Key**.
2. GitHub App: escopo **somente leitura** do repositório do portal; **nenhum** token no repo.
3. Deploy key: gerar par SSH, colar a chave **pública** no GitHub (Settings → Deploy keys → Read-only), a privada no Coolify.
4. **Auto-deploy: DESLIGAR** (Settings do projeto/app → uncheck auto-deploy/webhook). O deploy é manual por tag/commit (D72: nada publicado sem decisão do dono).

**Resultado esperado:** o Coolify lista o repositório. **Se falhar:** verificar permissões do GitHub App (só leitura do repo correto); regenerar a deploy key.

## 4. Criar o ambiente de HOMOLOGAÇÃO

1. Coolify → **Projects** → New Project → nome `portal-homologacao`.
2. Dentro do projeto → **New Resource** → **Dockerfile** → apontar para o repositório.
3. Build args (o Coolify passa para o Dockerfile):
   - `SITE_URL` = URL de homologação (docs/30 — ex.: `https://<tunnel-id>.trycloudflare.com` ou `https://staging.<dominio>`) — **obrigatório** https:// (D62);
   - `GIT_SHA` = `$(git rev-parse HEAD)` do commit a deployar (o Coolify expõe como variável em alguns setups; caso contrário, obter manualmente: `git rev-parse HEAD` no clone local e copiar);
   - `BUILD_DATE` = `$(date -u +%Y-%m-%dT%H:%M:%SZ)`.
4. **`SITE_ENV=staging`** (E2: noindex em todas as respostas, robots Disallow, sitemap 404 — docs/21 §10). **NUNCA em produção.**
5. **Dois serviços** no mesmo projeto/ambiente (mesma imagem; o Coolify gera uma build e o worker reutiliza):

### 4a. Serviço `app`
| Campo | Valor | Referência |
|---|---|---|
| Porta interna | 3000 (não publicar no host) | E1; M5 |
| Domínio/FQDN | o de homologação (docs/30) | docs/21 §10 |
| Variáveis | ver `.env.example` (SITE_URL, DATA_DIR=/app/data, TZ, TRUST_PROXY, RATE_LIMIT_*, SITE_ENV=staging, GIT_SHA, BUILD_DATE) | E1 |
| Health check | `/api/health` (o Dockerfile já tem; conferir no Coolify) | E1 |
| Limites | CPU 1.0, RAM 1g, NODE_OPTIONS=--max-old-space-size=640 | adm-eng |
| Réplicas | 1 (até 2 no pico; D72) | docs/18 §2.7 |
| Restart policy | unless-stopped | E1 |
| Logging | json-file, max-size 10m, max-file 3 | E1 |
| Read-only rootfs / tmpfs | `read_only: true` + tmpfs `/tmp` (via **Docker Compose** custom ou **Custom Docker Options** do Coolify — **confirmar na versão instalada**) | E1 |

### 4b. Serviço `ingest-worker`
| Campo | Valor | Referência |
|---|---|---|
| Command override | `node dist/cli/scripts/ingest.js daemon` | docs/17 §6, D52 |
| Volume | **o MESMO volume nomeado** `app-data` montado em `/app/data` (D23: lock por modalidade) | E1 |
| Porta | **nenhuma** (não atende HTTP) | D22 |
| Variáveis | DATA_DIR=/app/data, TZ=America/Sao_Paulo (sem SITE_URL — o worker não atende) | E1 |
| Health check | **desabilitar** o healthcheck HTTP da imagem; usar verificação de **processo** (`pgrep -f "dist/cli/scripts/ingest.js daemon"`) ou desabilitar no Coolify | E1 |
| Limites | CPU 0.5, RAM 256m | docs/18 §2.7 |
| Restart policy | unless-stopped | E1 |
| Logging | idem app | E1 |
| Read-only / cap_drop / no-new-privileges | idem app (via Compose custom; **confirmar**) | E1 |

**Resultado esperado:** o Coolify mostra os 2 serviços; `docker ps` (SSH) mostra 2 contêineres com o label `com.docker.compose.project=portal-homologacao` (ou equivalente do Coolify). **Se falhar:** o `app` não sobe → verificar se `SITE_URL` foi definida (o instrumentation.ts recusa subir sem, D62); o worker morre → ver logs do container (`docker logs <worker>`) e verificar que o `dist/cli` existe na imagem.

## 5. Volume de dados (persistência)

- O Coolify cria volumes nomeados automaticamente para recursos com storage configurado. Garantir que **app-data** (ou o nome dado) está montado em `/app/data` nos DOIS serviços (o MESMO volume).
- **NUNCA perder o volume num redeploy:** no Coolify, ao apagar/recriar um recurso, os volumes nomeados PERSISTEM se não forem explicitamente removidos — mas **confirme** em Volumes antes de deletar; em caso de dúvida, backup ANTES (docs/25 §2).
- **Provar:** criar um snapshot (`latest` ou backfill), anotar `GIT_SHA`/data, redeploy, e verificar que os dados continuam (`/api/health` não vira `unknown`).

## 6. Deploy controlado e rollback

- **Deploy manual:** Coolify → Resource → **Deploy** (botão). Sem auto-deploy.
- **Rollback:** o Coolify permite **redeploy de commit anterior** (Resource → Deploy → selecionar commit/tag). Como a imagem é construída pelo Coolify (Dockerfile), o rollback é **redeploy do commit anterior** com os mesmos build args. Alternativa: tag de imagem anterior no registry (se houver).
- **Provar:** anotar `release.gitSha` do `/api/health` antes e depois do redeploy — deve mudar.

## 7. Verificação pós-deploy (homologação)

```sh
# health: 200, release correto, modalidades ok/stale/unknown (nunca failing)
curl -s https://<homologacao-url>/api/health

# HTML informativo (200)
curl -s -o /dev/null -w '%{http_code}' https://<homologacao-url>/mega-sena

# conferidor: no-store + nonce (D61)
curl -sI https://<homologacao-url>/mega-sena/conferir | grep -i 'cache-control\|nonce'

# noindex de homologação (E2):
curl -sI https://<homologacao-url>/mega-sena | grep -i 'x-robots-tag'   # noindex,follow

# robots: Disallow /
curl -s https://<homologacao-url>/robots.txt

# sitemap: 404 em staging (E2)
curl -s -o /dev/null -w '%{http_code}' https://<homologacao-url>/sitemap.xml

# n8n/PostgreSQL seguem saudáveis:
docker ps --format '{{.Names}}\t{{.Status}}'
# comparar com o baseline do §2 — mesmos contêineres, mesmos estados
```

**Resultado esperado:** health 200 (ok ou degraded), noindex presente, sitemap 404, n8n/PostgreSQL `Up`. **Se falhar:** health unreachable → verificar porta interna do app (3000); n8n parado → **NÃO reinicie sem entender** (pode ser a rede/limites do compose); reverta (§6) e investigue.

## 8. Checklist de aceite da homologação

- [ ] `/api/health` 200 com `release.gitSha` do commit deployado
- [ ] `/mega-sena` 200 com HTML real (não 404/vazio)
- [ ] `/mega-sena/conferir` 200, `Cache-Control: no-store`, CSP com nonce
- [ ] `X-Robots-Tag: noindex` em todas as respostas (E2 staging)
- [ ] `robots.txt` com `Disallow: /` e SEM `Sitemap:`
- [ ] `/sitemap.xml` → 404
- [ ] Volume persiste num redeploy (dados não viram `unknown`)
- [ ] Worker rodando (`docker ps` + `pgrep` no container) e `status.json` atualizando
- [ ] n8n/PostgreSQL saudáveis (baseline §2 × §7)
- [ ] Rate limit ativo: 61ª req/min → 429 (docs/20 §7.3)
- [ ] Monitor (docs/24) e backup (docs/25) agendados no host

**Se algum falhar:** não avançar para produção; investigar e corrigir; o rollback é redeploy do commit anterior (§6).

## 9. Criterio de parada

**Não avançar** se: qualquer contêiner de n8n/PostgreSQL estiver parado/reiniciando; o health ficar `failing` (não apenas `degraded`) por mais de 30 min; o worker morrer repetidamente; o volume for perdido num redeploy. Nesses casos: rollback (§6), backup do volume (docs/25) e reavaliar.
