# 33 — Roteiro do DONO: 4 passos para a homologação

> Responsável: **op-logica** · 2026-12-10 · Roteiro curto para o dono executar. O detalhe completo está em `docs/29` (Coolify), `docs/30` (Cloudflare/firewall) e `docs/31` (P1/Search Console). Este roteiro não duplica — aponta.

## O que você precisa ter em mãos

| Acesso | Onde | Para quê |
|---|---|---|
| SSH da VPS Oracle | terminal com chave SSH | rodar comandos, cloudflared, firewall |
| Painel Coolify | navegador (login) | criar projeto/serviços, ver logs |
| Conta GitHub do repo | github.com/NicolasLara16/resultados-loteria | push do código |
| Conta Cloudflare | apenas para Quick Tunnel (sem domínio) | URL efêmera da homologação |
| Console Oracle | só no passo final (firewall) | fechar a origem |

## ANTES de começar: enviar o código ao GitHub

O Coolify busca o código no GitHub. O repo local está **à frente** do remoto:

```sh
git status                      # deve estar limpo
git log --oneline origin/main..HEAD   # mostra os commits pendentes (agora são 4)
git push origin main            # SO O DONO decide — nenhum agente faz push sem autorização expressa
```

**O que o CI dispara no push:** o GitHub Actions (`.github/workflows/ci.yml`) roda em push para main e em pull_request: `audit:gate`, `npm audit` de produção, format, lint, typecheck, vitest, build, `bundle:report`, build da CLI, LHCI e um job de imagem Docker com smoke. **Permissões mínimas** (`contents: read`), **sem segredos** no repo (`.env*` ignorados). Pode levar vários minutos.

**Se o CI falhar: NÃO prosseguir para o Coolify** — veja a aba Actions no GitHub e corrija antes. O repo no GitHub deve ser **privado ou público por decisão sua** (não assumimos).

**Última conferência antes de escrever:** `git log --oneline origin/main..HEAD` — **4 commits pendentes** (conferido em 2026-12-10).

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
   - **app**: porta interna 3000, `SITE_ENV=staging`, `SITE_URL=https://<url-de-homologacao>`, limites CPU 1.0 / RAM 1g / heap 640, health `/api/health`.
   - **ingest-worker**: command `node dist/cli/scripts/ingest.js daemon`, MESMO volume `app-data` em `/app/data`, **sem porta**, CPU 0.5 / RAM 256m.
3. Deploy manual (botão Deploy — sem auto-deploy).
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

### 4a. Quick Tunnel (sem domínio, sem custo)

```sh
# instalar cloudflared (REQUER AUTORIZAÇÃO DO DONO):
wget -qO /usr/local/bin/cloudflared \
  https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
chmod +x /usr/local/bin/cloudflared

# rodar apontando para o app interno (descobrir o IP do container no Coolify):
cloudflared tunnel --url http://<ip-container>:3000
```

**O que você deve ver:** uma URL `https://...trycloudflare.com` no stderr. Essa URL é **efêmera** — muda a cada restart. Use-a como `SITE_URL` num redeploy (D62: a URL precisa bater; docs/30 §1).

### 4b. Firewall Oracle (REQUER AUTORIZAÇÃO DO DONO — só DEPOIS de tudo funcionando)

> **AVISO DO SSH:** nunca fechar a porta 22 do seu IP. Testar o SSH numa **segunda sessão** antes de sair da atual. Reversão: restaurar as regras anotadas (docs/30 §3a). Fechar a origem (portas 80/443) para aceitar só Cloudflare ou usar Tunnel sem porta pública. No host, as regras vão no chain **DOCKER-USER** (Docker ignora INPUT). Detalhe e comandos: `docs/30 §3`.

**Pare se:** perdeu acesso SSH ou o Coolify → **reverter a última regra** e reavaliar.

---

## Se algo falhar

**PARE, não tente consertar, copie a mensagem/saída e avise o Gerente.**

## Decisões pendentes do dono

1. **Destino da cópia de backup** fora da VPS: PC do dono ou rclone para armazenamento gratuito (docs/25 §4 — escolher e configurar o remote).
2. **Janela e hora para a carga k6** contra a homologação (docs/28 — gerador fora da VPS; o dono libera e agenda).
3. **Autorizações sequenciais**: (i) push ao GitHub; (ii) deploy de homologação; (iii) depois e só depois, deploy público (D72 — nada é publicado sem decisão explícita do dono).
