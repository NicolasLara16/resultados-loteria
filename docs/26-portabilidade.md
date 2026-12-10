# 26 — Portabilidade: instalar, migrar e não depender de um único provedor (Fase 05, E10/E11)

> Responsável: **op-logica** · 2026-12-10 · Objetivo: o portal inteiro deve ser **reinstalável em qualquer servidor arm64/amd64** a partir de: repositório Git + volume de dados (.data) + envs do cofre. Nada exclusive da Oracle; Coolify e Cloudflare são conveniências trocáveis. Referências: docs/21 (CDN), docs/25 (backup/restore), E1 (compose), D72.

## 1. Requisitos mínimos do servidor

| Requisito | Mínimo recomendado | Fonte/porquê |
|---|---|---|
| Arquitetura | **arm64 ou amd64** (imagem multi-arch, D68) | docs/18 §2.5 |
| CPU/RAM | 2 vCPU / 4 GB **para só o portal** (produção com CDN: L2/L3/L5 reprovam 1 núcleo sem réplicas — D72); os 2 OCPU/12 GB da Oracle Always Free comportam portal + serviços existentes | docs/18 §2.7, docs/20 §7, D72 |
| Disco | 20 GB (imagem ~400 MB + volume .data < 1 GB hoje + logs + backups locais) | docs/25 |
| Docker | Engine ≥ 24 + plugin compose; usuário do dono no grupo docker | E1 |
| Software no host | Coolify **ou** Docker+compose manual; `cron`; `node` (CLI/verify/monitor), `curl`, `openssl`, `tar`, `sha256sum` | E6/E9 |
| Porta de entrada | 80/443 via proxy (Coolify/Traefik) → containers SEM porta publicada (rede dedicada, E1) | docs/08 M5 |
| Saída | O `ingest-worker` precisa acessar os hosts da allowlist (443) — `src/data/sources/hosts.ts`; sem allowlist dinâmica (D11) | — |
| Sistema operacional | Linux LTS (Ubuntu 24.04/Debian 12 testados pela base alpine + Docker) | — |

## 2. Instalação em um servidor NOVO (arm64/amd64)

1. **Instalar Docker** (get.docker.com) + Coolify **ou** só Docker (compose manual).
2. **Obter o código**: `git clone <repo>` (o repo é a fonte do build; commit/tag conhecida).
3. **Build da imagem** (multi-arch, D68) **ou** importar do registry/da outra VPS (§3):
```sh
docker buildx build --platform linux/arm64,linux/amd64 \
  --build-arg SITE_URL='https://<dominio>' \
  --build-arg GIT_SHA="$(git rev-parse HEAD)" \
  --build-arg BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  -t portal-loterias:<tag> --push <registry>/<dono>/portal-loterias:<tag> .
```
   *(Se não houver registry: `docker save` na origem + `docker load` no destino — §3.)*
4. **Env do cofre** no novo host: `SITE_URL`, `TRUST_PROXY`, `RATE_LIMIT_*`, `GIT_SHA`, `BUILD_DATE` (lista completa em `.env.example`, E1). **Sem segredos em arquivo de repo.**
5. **Volume de dados**: restaurar o backup mais recente — `sh scripts/ops/restore.sh <tar.gz> --out /tmp/portal-restore` e copiar para o volume `portal-loterias_app-data` (passos exatos impressos pelo script; docs/25 §5).
6. **Subir a stack**: `APP_IMAGE=<imagem> SITE_URL=... TRUST_PROXY=... docker compose -f deploy/docker-compose.reference.yml up -d` (app + ingest-worker; rede `portal-internal` própria — **não toca** nas redes de outros serviços).
7. **Provar localmente antes de publicar**:
```sh
curl -s http://127.0.0.1:3000/api/health   # via exec no container, sem porta pública
docker ps --filter label=com.docker.compose.project=portal-loterias  # 2 rodando
```
8. **Publicar**: apontar o proxy/CDN para a nova origem (§4) e repetir os checks do checklist docs/21 §9 (HSTS, cache, Host, WAF/rate limit).

## 3. Migrar de um servidor A para um B (containers + dados, interrupção mínima)

1. **Pré-requisito**: backups válidos (docs/25) — `backup.sh` no A; copiar `portal-data-*.tar.gz` + `.sha256` para B (scp/rclone/USB).
2. **Imagem**: no B, `docker load` do `docker save` do A **ou** pull do mesmo registry/tag (a release deve ser a MESMA: conferir `release.gitSha` no health do A e do B).
3. **Dados**: restaurar no B (§2 passo 5) com **quiescência** — `docker stop` do worker no A ANTES do último backup, para o RPO zerar.
4. **Env**: replicar as envs do cofre no B (mesmos valores; `SITE_URL` idêntico — D62).
5. **Corte**: no A `docker stop <app> <ingest-worker>`; no B `docker compose up -d`; provar health no B; então re-apontar o proxy/CDN (§4). Interrupção real: segundos (o DNS/CDN re-aponta; o HTML cacheado na CDN continua servindo durante o corte — D61).
6. **Verificação pós-corte**: docs/22 (matriz) como fumaça + `/api/health` ok + 1 página.
7. **Desligar o A** só após o checklist completo; manter o A de pé até o fim da janela de observação (docs/24).

## 4. Trocar a origem no Cloudflare (sem downtime)

1. **Nova origem UP e provada** ANTES (health 200 atrás do novo host; §2 passo 7).
2. Cloudflare → **DNS**: o registro A/AAAA que aponta para a VPS é o único ponto a trocar (a zona/proxy laranja NÃO muda; SSL Full strict mantido — docs/21 §1).
   - Origem atrás de **túnel** (Cloudflare Tunnel): migrar o conector para o novo host em vez do A/AAAA.
3. **Firewall do B**: liberar 80/443 SÓ para as faixas da Cloudflare (docs/21 §1.3) e fechar acesso direto (condição do `TRUST_PROXY=1`, §5 de docs/21).
4. **Provar de novo** no B: os 8 checks de docs/21 §7 (cf-cache-status, nonce diferente no conferidor, 429 na 61ª, etc.).
5. Nenhuma mudança de código/env é necessária se `SITE_URL` for o mesmo domínio (D62) — só a origem física muda.

## 5. Sem dependência exclusiva da Oracle

| Componente | Hoje (referência) | Alternativa equivalente | O que muda |
|---|---|---|---|
| Servidor | Oracle Always Free (Ampere arm64) | Qualquer VPS amd64/arm64 (Hetzner, Slicify, PC próprio, etc.) | Dimensionar por docs/26 §1; **custo muda** (docs/27) |
| Proxy/ingresso | Coolify (Traefik embutido) | Coolify em outro host, Traefik manual, ou qualquer reverse proxy que respeite `x-forwarded-for` | Ajustar `TRUST_PROXY` conforme quem injeta o IP |
| DNS/CDN/WAF | Cloudflare (D72) | Outra CDN com: respeito a `Cache-Control` de origem, WAF, rate limit (docs/21 §3/§5) | Reescrever docs/21 §3-§6 no novo produto |
| Registry de imagem | Registro da própria VPS / `docker save` | Docker Hub, GHCR (conto de transferência — docs/27) | Nenhum no app |
| Git | Repositório local/remoto do dono | Qualquer remoto Git | CI reconfigurado (D68 usa GitHub Actions) |
| **Nada no app depende de**: | Oracle APIs, Coolify APIs, Cloudflare APIs | — | o código só lê `DATA_DIR` e envs (D11: hosts fixos em código) |

## 6. Checklist de portabilidade (resumo)

- [ ] Backup válido restaurado (docs/25 §5) e `verify` OK nas modalidades.
- [ ] `release.gitSha` idêntico entre origem e destino (mesma imagem).
- [ ] Ens of cofre replicados; `.env.example` como índice de chaves (E1).
- [ ] Health 200 + 2 containers + `/mega-sena` 200 (docs/24 §2).
- [ ] Borda reprovada: HSTS/bypass/Host/WAF/rate limit (docs/21 §9 item 2).
- [ ] Monitor e backup agendados no NOVO host (docs/24 §2, docs/25 §2).
- [ ] Gate de dono para o corte final (D72: nada publicado sem decisão explícita).
