# 33 — Roteiro do DONO: 4 passos para a homologação

> Responsável: **op-logica** · 2026-12-10 · rev. 2026-12-11 (ARM64, CI, SITE_URL) · Roteiro curto para o dono executar. O detalhe completo está em `docs/29` (Coolify), `docs/30` (Cloudflare/firewall) e `docs/31` (P1/Search Console). Este roteiro não duplica — aponta.

## O que você precisa ter em mãos

| Acesso | Onde | Para quê |
|---|---|---|
| SSH da VPS Oracle | terminal com chave SSH | rodar comandos, cloudflared, firewall |
| Painel Coolify | navegador (login) | criar projeto/serviços, ver logs |
| Conta GitHub do repo | github.com/NicolasLara16/resultados-loteria | conferir o CI e deploys futuros |
| Conta Cloudflare | **desnecessária** para o Quick Tunnel (sem domínio, sem conta) | só quando houver domínio (futuro) |
| Console Oracle | só no passo final (firewall) | fechar a origem |

## ANTES de começar: conferir o código no GitHub

O código **JÁ está no GitHub**: `origin/main = 219da72` (conferido em 2026-12-11) e o CI do último push está **verde** (run `48781161835`: ci, imagem Docker amd64+arm64, LHCI — <https://github.com/NicolasLara16/resultados-loteria/actions>). **Não é preciso fazer push agora.**

O dono confere que o CI do commit que o Coolify vai usar está verde:

```sh
# no seu PC (opcional):
git ls-remote https://github.com/NicolasLara16/resultados-loteria.git HEAD   # SHA atual do remoto
gh run list -R NicolasLara16/resultados-loteria --limit 3                   # ou veja a aba Actions
```

**O que o CI dispara a cada push para main** (`.github/workflows/ci.yml`): `audit:gate`, `npm audit` de produção, format, lint, typecheck, vitest, build, `bundle:report`, build da CLI, LHCI e um job de imagem Docker com smoke (amd64+arm64). **Permissões mínimas** (`contents: read`), **sem segredos** no repo (`.env*` ignorados). Pode levar ~25 min.

**Se o CI do commit estiver vermelho: NÃO prosseguir para o Coolify** — veja a aba Actions no GitHub e corrija antes. O repo no GitHub deve ser **privado ou público por decisão sua** (não assumimos). Push futuro (novos commits) continua sendo decisão do dono — nenhum agente faz push sem autorização expressa dele.

---

## Passo 1 — Testar alcance à CAIXA (P1)

**Objetivo:** provar que a VPS alcança a CAIXA sem bloqueio. Detalhe completo: `docs/31 §1`.

> **AVISO:** avisar o Gerente/manager ANTES de rodar (1 único GET autorizado **só** para este teste; **nunca em laço**).

```sh
curl -sS --max-time 10 --max-filesize 1048576 \
  --user-agent 'portal-loterias-ingest/1' \
  -H 'Accept: text/html' \
  --dump-header /tmp/p1-headers.txt \
  -o /tmp/p1-body.html \
  -w 'HTTP_CODE=%{http_code}\n' \
  'https://loterias.caixa.gov.br/Paginas/Lotomania.aspx'
```

**O que você deve ver:** `HTTP_CODE=200` e o corpo em `/tmp/p1-body.html` contendo texto sobre Lotomania.

**Pare se:** 403/captcha → **D69, não repetir**; 302 → não seguir; timeout → diagnosticar rede. Anotar no modelo `docs/31 §1.4`. Descartar os arquivos: `rm /tmp/p1-body.html /tmp/p1-headers.txt`.

---

## Passo 2 — Verificar a VPS (SOMENTE LEITURA)

**Objetivo:** anotar o baseline para conferir depois que n8n e PostgreSQL continuam saudáveis. Detalhe: `docs/29 §1`.

```sh
docker ps --format '{{.Names}}\t{{.Status}}\t{{.Ports}}'
free -h
df -h
nproc
ss -tlnp | grep LISTEN
docker network ls
docker volume ls
```

**O que anotar sobre n8n e PostgreSQL:** nomes dos contêineres, portas usadas, volumes montados, redes, estado (Up). Anotar RAM/disco livres.

**Pare se:** pouca RAM ou disco livre (< 20%), ou conflito de porta com o portal (3000 já ocupada por outro serviço).

---

## Passo 3 — Criar o ambiente de homologação no Coolify

**Objetivo:** subir 2 serviços (app + ingest-worker) com a imagem do repositório. Detalhe completo: `docs/29 §2-§8`.

1. Conectar o repo ao Coolify (docs/29 §3 — GitHub App read-only, auto-deploy **desligado**).
2. Criar projeto `portal-homologacao` e os 2 serviços — **alternativa mais simples:** 1 recurso **Docker Compose** (Build strategy "Docker Compose", Base Directory `/`, arquivo `deploy/docker-compose.coolify.yml`, branch `main`; o Coolify constrói a imagem e sobe os 2 serviços — detalhes em `docs/29 §4c`). Caminho manual (2 recursos a partir do Dockerfile):
   - **app**: porta interna 3000, `SITE_ENV=staging`, `SITE_URL` no **1º deploy = placeholder `https://homologacao.invalid`** (aceito pela validação; a URL real entra depois, passo 4a — ovo-e-galinha: `docs/30 §1` item 4), limites CPU 1.0 / RAM 1g / heap 640, health `/api/health`.
   - **ingest-worker**: command `node dist/cli/scripts/ingest.js daemon`, MESMO volume `app-data` em `/app/data`, **sem porta**, CPU 0.5 / RAM 256m.
3. Deploy manual (botão Deploy — sem auto-deploy). **Validar o health DENTRO da VPS, sem expor:**
```sh
docker exec <container-app> wget -qO- http://127.0.0.1:3000/api/health
```
4. Conferir o checklist de aceite: `docs/29 §8` (curl -I em health/hub/conferir, noindex, sitemap 404, volume persiste).
5. Conferir que n8n e PostgreSQL seguem saudáveis (comparar com o baseline do passo 2):
```sh
docker ps --format '{{.Names}}\t{{.Status}}'
```

**O que você deve ver:** 2 contêineres `Up`, health 200, n8n/PostgreSQL `Up` como antes.

**Pare se:** qualquer sinal de lentidão/queda em n8n ou PostgreSQL → **parar o deploy e avisar**; app não sobe → verificar `SITE_URL` e logs; worker morre → ver logs do container.

---

## Passo 4 — Endereço de homologação (Quick Tunnel) + firewall (só depois)

**Objetivo:** ter uma URL https para acessar a homologação de fora da VPS. Detalhe: `docs/30 §1` (Quick Tunnel) e `§3` (firewall, REQUER AUTORIZAÇÃO).

### 4a. Quick Tunnel (sem domínio, sem custo, sem conta Cloudflare)

A VPS Oracle é **ARM64** (Ampere) — o binário correto é `cloudflared-linux-arm64`, **NÃO** `cloudflared-linux-amd64` (fonte oficial: <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/>):

```sh
# 1. detectar a arquitetura (saída esperada na VPS Oracle Ampere: aarch64):
uname -m    # aarch64 = arm64 | x86_64 = amd64

# 2. baixar o binário da ARQUITETURA detectada:
#    arm64:  https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64
#    amd64:  https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 (SÓ se x86_64)
wget -qO /usr/local/bin/cloudflared \
  https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64
chmod +x /usr/local/bin/cloudflared

# 3. conferir a versão e o checksum SHA256 (a página de CADA release em
#    https://github.com/cloudflare/cloudflared/releases lista os SHA256 de
#    todos os binários; compare com o valor da release da sua versão):
cloudflared --version
sha256sum /usr/local/bin/cloudflared

# 4. rodar o Quick Tunnel (comando oficial: cloudflared tunnel --url
#    http://localhost:<porta>; aqui, o IP do container na rede docker do
#    Coolify — docs/30 §1 passo 3 — pois a porta não é publicada):
cloudflared tunnel --url http://<ip-container>:3000
```

**O que você deve ver:** uma URL `https://...trycloudflare.com` no stderr (oficial: <https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/>). Limitações oficiais: **sem SLA** (só teste/homologação), o hostname **muda a cada criação** do túnel e há teto de **200 requisições em voo** (requisições além disso recebem 429).

**Feche o ciclo do `SITE_URL` (ovo-e-galinha):** 1º deploy já subiu com o placeholder `https://homologacao.invalid` (passo 3). Com a URL real do túnel anotada: troque `SITE_URL` no painel pela `https://<random>.trycloudflare.com` e **REDEPLOY** (build novo — canonical/OG/sitemap/JSON-LD apontam para a URL do build; sequência completa em `docs/30 §1` item 4). Se o túnel reiniciar e a URL mudar, repita a troca + redeploy.

**REQUER AUTORIZAÇÃO DO DONO:** instalar o cloudflared (binário novo no host). **Reversão:** `rm /usr/local/bin/cloudflared` (não afeta outros serviços; docs/30 §1).

**Alternativa SEM instalar binário (recomendada):** rodar o cloudflared como **container efêmero** na rede do recurso — `docker run --rm --network <REDE_DO_RECURSO> cloudflare/cloudflared:latest tunnel --no-autoupdate --url http://app:3000` — liga o túnel ao `app` **sem publicar a porta 3000** e sem tocar Traefik/Coolify/n8n/PostgreSQL; descobrir a rede, limites, verificação e desfazer: **`docs/30 §1` item 5**.

### 4b. Firewall Oracle (REQUER AUTORIZAÇÃO DO DONO — só DEPOIS de tudo funcionando)

> **AVISO DO SSH:** nunca fechar a porta 22 do seu IP. Testar o SSH numa **segunda sessão** antes de sair da atual. Reversão: restaurar as regras anotadas (docs/30 §3a). Fechar a origem (portas 80/443) para aceitar só Cloudflare ou usar Tunnel sem porta pública. No host, as regras vão no chain **DOCKER-USER** (Docker ignora INPUT). Detalhe e comandos: `docs/30 §3`.

**Pare se:** perdeu acesso SSH ou o Coolify → **reverter a última regra** e reavaliar.

---

## Se algo falhar

**PARE, não tente consertar, copie a mensagem/saída e avise o Gerente.**

## Decisões pendentes do dono

1. **Destino da cópia de backup** fora da VPS: PC do dono ou rclone para armazenamento gratuito (docs/25 §4 — escolher e configurar o remote).
2. **Janela e hora para a carga k6** contra a homologação (docs/28 — gerador fora da VPS; o dono libera e agenda).
3. **Autorizações restantes:** homologação **JÁ autorizada** pelo dono (2026-12-11); deploy público só DEPOIS da homologação e por decisão explícita (D72 — nada é publicado sem ela). Push futuro de novos commits é decisão do dono.
