# 30 — Cloudflare/homologação/firewall (Fase 05, M2)

> Responsável: **op-logica** · 2026-12-10 · rev. 2026-12-11 (ARM64, SITE_URL) · Para o DONO executar. **Nada pago, nenhum domínio registrado.** Base: docs/21 (§1-§6 config, §9 checklist D72, §10 staging), docs/29 (deploy Coolify), docs/26 (portabilidade). Alterações sensíveis marcadas **REQUER AUTORIZAÇÃO DO DONO**; cada uma tem plano de reversão.

## 1. Endereço de homologação (sem domínio, sem custo)

| Opção | Como funciona | Prós | Contras | Recomendação |
|---|---|---|---|---|
| **Quick Tunnel** (`trycloudflare.com`) | `cloudflared tunnel --url http://localhost:3000` gera URL **aleatória e efêmera** (ex.: `https://x-y-z.trycloudflare.com`); sem conta | Zero config, zero custo, HTTPS pronto | URL muda a cada restart; **sem SLA**; não usar em produção | **Recomendada para homologação** |
| **Cloudflare Tunnel nomeado** | exige domínio na Cloudflare; URL fixa | URL fixa, SLA da CDN | exige domínio (fase futura, D72) | Usar quando o domínio existir |
| **IP:porta + Basic Auth + firewall** | acessar `http://<ip-vps>:3000` diretamente com firewall por IP do dono | URL fixa, sem tunnel | sem HTTPS (a menos que se configure cert); **expõe a origem** | Evitar; só se cloudflared não funcionar |

**Procedimento Quick Tunnel (recomendado para homologação):**

1. SSH na VPS (o dono).
2. Instalar `cloudflared` (binário único, sem daemon) — **alternativa SEM container; a Opção A recomendada (item 5) usa o container oficial `cloudflare/cloudflared` e dispensa este passo**. A VPS Oracle é ARM64 (Ampere) — o binário correto é `cloudflared-linux-arm64`, NÃO `cloudflared-linux-amd64` (tabela oficial de downloads: <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/>):
```sh
# detectar a arquitetura (saída esperada na VPS Oracle Ampere: aarch64):
uname -m    # aarch64 = arm64 | x86_64 = amd64

# baixar o binário da ARQUITETURA detectada (arm64 abaixo; amd64 SÓ se x86_64):
wget -qO /usr/local/bin/cloudflared \
  https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64
# amd64: https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
chmod +x /usr/local/bin/cloudflared

# conferir a versão e o checksum SHA256 (a página de CADA release em
# https://github.com/cloudflare/cloudflared/releases lista os SHA256 de
# todos os binários — compare com o valor da release da sua versão):
cloudflared --version
sha256sum /usr/local/bin/cloudflared
```
3. Rodar apontando para o app interno do Coolify (**a porta do container 3000, não a do host — o Coolify não publica porta**; comando oficial do Quick Tunnel: `cloudflared tunnel --url http://localhost:<porta>`, <https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/>):
```sh
# descobrir a porta interna exposta pela rede docker do Coolify:
docker inspect portal-homologacao-app-<id> --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'
# o IP é interno à rede docker; o cloudflared precisa rodar na MESMA rede ou
# o Coolify publica uma porta interna no host — verificar no painel (Domains) ou:
docker port <container>  # pode não ter; então usar o IP do container diretamente
```
```sh
cloudflared tunnel --url http://<ip-container>:3000
# sai uma URL tipo https://abc-def-ghi.trycloudflare.com
```
**Resultado esperado:** a URL aparece no stderr do cloudflared. **Se falhar:** verificar que o IP do container é alcançável do host; se o Coolify isolou a rede, `docker exec` no host ou adicionar o cloudflared como serviço na MESMA rede docker. Limitações oficiais do Quick Tunnel (<https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/>): sem SLA (só teste/homologação), hostname muda a cada criação do túnel, teto de 200 requisições em voo (além disso → 429).

4. **`SITE_URL` da homologação (ovo-e-galinha, resolvido em 4 etapas):** a URL do Quick Tunnel só existe DEPOIS que o túnel sobe e muda a cada restart, mas o `SITE_URL` entra no BUILD (o Dockerfile exige build-arg `https://`, D62; o servidor recusa subir sem — `src/instrumentation.ts`). O placeholder é aceito: `src/lib/site-url.ts` valida **qualquer** origem `https://` (sem verificação de TLD), então `https://homologacao.invalid` passa no build e no runtime. Sequência:
   - **(a) 1º deploy com placeholder:** `SITE_URL=https://homologacao.invalid` (só para subir e validar o health DENTRO da VPS, sem expor):
     ```sh
     docker exec <container-app> wget -qO- http://127.0.0.1:3000/api/health
     ```
     (o healthcheck do compose já faz essa mesma checagem; confira também `docker logs <container-app>`)
   - **(b) subir o Quick Tunnel** (passo 3) e **anotar** a URL `https://<random>.trycloudflare.com`.
   - **(c) trocar o `SITE_URL` no painel pela URL real e REDEPLOY** (build novo).
   - **(d) impacto e manutenção:** no 1º deploy os metadados (canonical/OG/sitemap/JSON-LD) apontam para o placeholder — irrelevante em homologação, pois `SITE_ENV=staging` mantém `noindex`, robots `Disallow` e sitemap 404 (docs/21 §10); após (c) apontam para a URL real. Se o túnel reiniciar e a URL mudar: repetir (b)-(c) com a URL nova (troca no painel + redeploy). Por isso o Quick Tunnel serve **só para homologação**; domínio fixo = Tunnel nomeado (§2), decisão posterior (D72).

5. **Ligar o túnel ao `app` SEM publicar a porta 3000 — Opção A (RECOMENDADA): container avulso na rede do recurso.**

   > Análise 2026-12-11 (docs/29 §4c + docs oficiais abaixo). O cloudflared entra na rede DEDICADA do recurso do compose e aponta direto para o serviço `app`. **Nada é publicado no host; o compose, o Traefik, o Coolify, o n8n e o PostgreSQL não são tocados.** Fontes: rede por recurso e "serviços se alcançam pelo nome do serviço" (<https://coolify.io/docs/applications/builds/docker-compose> — "Compose networking" e "Domains"); comandos/limites do `docker run` e DNS do Docker: comportamento padrão do Docker; imagem oficial multi-arch amd64+arm64 do `cloudflare/cloudflared` (Docker Hub, tags `latest`); Quick Tunnel (<https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/>).

   **Descobrir a rede e os containers (SOMENTE LEITURA):**

   ```sh
   # containers do recurso (os nomes reais têm sufixo do Coolify — anote):
   docker ps --format '{{.Names}}\t{{.Image}}\t{{.Status}}' | grep -i portal-loterias

   # redes do container app — a dedicada do recurso (nome com prefixo do
   # compose/Coolify; anote; o ingest-worker tem de estar na MESMA rede):
   docker inspect <nome-do-app> \
     --format '{{range $rede, $cfg := .NetworkSettings.Networks}}{{$rede}}{{"\n"}}{{end}}'

   # quem está anexado a essa rede (esperado: app, ingest-worker; depois o túnel):
   docker network inspect <REDE_DO_RECURSO> \
     --format '{{range .Containers}}{{.Name}}{{"\n"}}{{end}}'
   ```

   **Subir o túnel (efêmero, limitado, SEM nada publicado):** a imagem oficial `cloudflare/cloudflared` tem linux/arm64 nativo (confere com a VPS Ampere):

   ```sh
   docker run -d --name portal-tunel --rm \
     --network <REDE_DO_RECURSO> \
     --cpus 0.25 --memory 128m \
     cloudflare/cloudflared:latest \
     tunnel --no-autoupdate --url http://app:3000

   # ler a URL https://<random>.trycloudflare.com (sai no log/stderr):
   docker logs portal-tunel
   ```

   - `--rm` + `docker stop` destroem o container SEM deixar resíduo: nenhuma rede, volume ou arquivo é criado por você (só a rede JÁ EXISTENTE do recurso é usada).
   - `--cpus/--memory` limitam o túnel; os limites do app (1 CPU/1 GB) e do worker (0,5/256 MB) do compose NÃO mudam (nenhum arquivo alterado).
   - O túnel aponta SOMENTE para o `app`. O `ingest-worker` não atende HTTP (sem porta; não é alvo).
   - `http://app:3000` usa o DNS do Docker: dentro da rede do recurso os serviços se alcançam pelo NOME do serviço (doc do Coolify). **Se não resolver**, use o nome REAL do container do app (com sufixo, do `docker ps`) — não confirmado: verificar na homologação.
   - O Docker NÃO confirma na doc do Coolify restrições a um container EXTERNO anexado à rede do recurso (comportamento padrão do Docker) — o teste do item 8 valida.

   **A URL real antes do build definitivo:** o 1º deploy já está de pé com `SITE_URL=https://homologacao.invalid` (item 4-a); o túnel acima é o alvo de pé — leia a URL com `docker logs portal-tunel`, anote, troque `SITE_URL` no painel e REDEPLOY (item 4-c). Se o túnel parar/reiniciar e a URL mudar: `docker stop portal-tunel`, rode de novo (novo `docker run`), leia a URL nova nos logs e repita a troca + redeploy.

   **Por que NÃO a Opção B (túnel → Traefik do Coolify):**

   | Critério | A: túnel na rede do recurso (recomendada) | B: túnel → Traefik (coolify-proxy) |
   |---|---|---|
   | Segurança | túnel só alcança a rede DEDICADA do recurso | tráfego passa pelo proxy COMPARTILHADO (n8n/PostgreSQL/Coolify usam o MESMO Traefik) |
   | Simplicidade | 1 `docker run`; nenhum arquivo/painel | exige criar um **Domain** no Coolify IGUAL à URL efêmera, que muda a cada restart |
   | Reversibilidade | `docker stop` (--rm): zero resíduo | altera a roteação do proxy global — mais superfície para errar |
   | Impacto nos demais serviços | nenhum (rede própria; nada publicado) | regras de Host no proxy de todos |
   | Publicar porta 3000 | NUNCA | NUNCA (mas o Traefik do host precisa ser alcançável, ex.: localhost:80) |
   | TLS | HTTPS na borda do Cloudflare (Quick Tunnel) | TLS no Traefik/host a tratar |
   | URL muda a cada restart | troca `SITE_URL` + redeploy (item 4) | MESMO trabalho + atualizar o Domain no Coolify a cada troca |

   Opção A2 (serviço extra no compose) DESCARTADA: exigiria alterar o `deploy/docker-compose.coolify.yml` validado pela CI (e novo ciclo de gates/commit) para acoplar uma ferramenta temporária de homologação ao compose de produção — desnecessário.

   **Testar (SOMENTE LEITURA; item 8 detalha saídas esperadas):**

   ```sh
   # de dentro da rede do recurso (busybox efêmero, --rm: não altera nada):
   docker run --rm --network <REDE_DO_RECURSO> busybox \
     wget -qO- http://app:3000/api/health
   ```

   **Verificação (SOMENTE LEITURA) e saída esperada:**

   ```sh
   # health LOCAL no container do app — JSON com release/status ("ok" ou "degraded"):
   docker exec <nome-do-app> wget -qO- http://127.0.0.1:3000/api/health

   # de FORA da VPS (seu PC), pela URL do túnel:
   curl -s -o /dev/null -w '%{http_code}\n' \
     https://<random>.trycloudflare.com/api/health          # esperado: 200
   curl -sI https://<random>.trycloudflare.com/mega-sena \
     | grep -i x-robots-tag                                 # esperado: noindex (SITE_ENV=staging; docs/21 §10)

   # NO HOST da VPS: a porta 3000 NÃO pode aparecer publicada:
   ss -ltnp | grep 3000                                     # esperado: NENHUMA linha
   ```

   > A rede do recurso **não é `internal: true`**: o `ingest-worker` precisa de saída para a internet (fala com as fontes oficiais da CAIXA — esperado, docs/17). O túnel também tem saída, mas só FAALA com o `app` (`--url http://app:3000`); o worker não escuta nada, então não é alvo.

   **Parar e desfazer TUDO (sem afetar n8n/PostgreSQL/Coolify):**

   ```sh
   docker stop portal-tunel    # a URL morre com o túnel; --rm remove o container
   docker rmi cloudflare/cloudflared:latest busybox   # opcional: liberar as imagens
   ```

   Nenhuma rede/volume/regra é criada por você em nenhum momento — não há mais nada a desfazer.

   **Se remover o recurso no Coolify (ex.: fim da homologação):** a doc oficial avisa que a opção **"Permanently delete all volumes associated with this resource."** vem **MARCADA POR PADRÃO** ao deletar o recurso e APAGA os volumes dele (<https://coolify.io/docs/core/persistent-storage/storage-mounts/overview> — "The volume stays until you delete it..."). Para **preservar** o volume `app-data`: desmarcar essa opção na exclusão — e mesmo assim faça backup ANTES (docs/25 §2). "Persistent storage is not a backup" (mesma doc).

**REQUER AUTORIZAÇÃO DO DONO:** instalar cloudflared na VPS (o binário é novo no host). **Reversão:** `rm /usr/local/bin/cloudflared` (não afeta outros serviços).

## 2. QUANDO houver domínio: Cloudflare de produção (sem registrar agora; D72)

> Referência completa: docs/21 §1-§6 (não duplicar aqui — cite-se). Passos de interface resumidos com objetivo e forma de achar:

| Passo | Objetivo | Onde no Coolify/Cloudflare | Confirmação |
|---|---|---|---|
| 1. DNS | Registrar o domínio e apontar nameservers para Cloudflare | Painel Cloudflare → Add Site (sem custo) → copiar nameservers → registrar no provedor | `dig NS <dominio>` mostra ns da Cloudflare |
| 2. WWW↔Apex | Redirect Rule 301 para o host canônico | Cloudflare → Rules → Redirect Rules | `curl -I` mostra 301 |
| 3. Proxy laranja | Ativar proxy no registro A/AAAA | Cloudflare → DNS → clicar nuvem | `dig` retorna IPs da Cloudflare |
| 4. SSL Full (strict) | Certificado válido na origem | Cloudflare → SSL/TLS → Full (strict) | `curl -I` mostra cert válido |
| 5. HTTPS obrigatório | "Always Use HTTPS" | Cloudflare → SSL/TLS → Edge Certificates | `curl http://` → 301 https |
| 6. Cache rules | Conforme docs/21 §3 (respeitar origem) | Cloudflare → Caching → Cache Rules | `cf-cache-status` confere |
| 7. Rate limit R1 | 60 req/min `/api/*` + conferidor (plano free: 1 regra) | Cloudflare → Security → WAF → Rate limiting rules | 61ª req → 429 |
| 8. WAF básico | docs/21 §5 W1-W4 | Security → WAF → Custom rules | POST → Block (W1) |
| 9. Desligar injetores | Rocket Loader, Email Obfuscation, Zaraz, etc. | Cloudflare → Speed/Scrape Shield | HTML byte-a-byte (§7 docs/21) |
| 10. CF-Connecting-IP | Traefik/Coolify confia no header da CF | Coolify env `TRUST_PROXY=1` + docs/21 §5 | `curl` no /api/health mostra IP real |

**Condicao de go-live:** checklist completo de docs/21 §9 (D72).

## 3. Firewall Oracle + host (fechar a origem)

> **REQUER AUTORIZAÇÃO DO DONO** em CADA alteração abaixo. Objetivo: n8n/PostgreSQL/coolify NÃO são tocados; a origem do portal fica fechada; SSH continua acessível ao dono. **Reversão de cada passo documentada.**

### 3a. Oracle Cloud — NSG/Security List na VCN

1. Console Oracle → Networking → Virtual Cloud Networks → a VCN da VPS → Security Lists (ou NSG).
2. **Anotar as regras atuais** (screenshot/copy) — é o baseline de reversão.
3. **Fechar portas 80/443 para a internet** (a origem só deve aceitar Cloudflare ou Tunnel):
   - Regras Ingress: DELETE as que liberam 80/443 de `0.0.0.0/0`.
   - ADD regras para **faixas de IP da Cloudflare** (lista oficial em <https://www.cloudflare.com/ips/>) em 80/443.
   - Se usar Cloudflare Tunnel: **nenhuma porta pública para o app** (o tunnel sai por dentro; manter só SSH 22 e as portas do Coolify/n8n já existentes).
4. **Manter SSH 22** restrito ao IP do dono (a regra já existe; não alterar).

**Reversão:** restaurar as regras anotadas no passo 2. **Se falhar:** perder SSH → acessar via Console Oracle → Cloud Shell → Console Connection (serial) — MAS evitar chegando a esse ponto.

### 3b. Firewall do host (iptables/ufw — CUIDADO com Docker)

> **Docker ignora o iptables INPUT chain**: os containers publicados nas redes docker passam pelo **DOCKER-USER** chain. As regras devem ir lá para afetar tráfego de containers.

```sh
# ver o estado atual e ANOTAR (baseline de reversão):
iptables -L -n -v

# DOCKER-USER: fechar o acesso DIRETO à porta do app (a origem só via Cloudflare):
# (as faixas de IP da Cloudflare estão em https://www.cloudflare.com/ips/)
iptables -I DOCKER-USER -p tcp --dport 3000 -m set --match-set cloudflare src -j RETURN
iptables -I DOCKER-USER -p tcp --dport 3000 -j DROP

# REVERSÃO: iptables -D DOCKER-USER -p tcp --dport 3000 -j DROP

# PERSISTIR (debian/ubuntu): apt install iptables-persistent && netfilter-persistent save
# (verificar o mecanismo da distro instalada)
```

**Não usar `ufw enable`** se o host já usa iptables com Docker (pode quebrar a rede dos containers). Se o host já usa ufw, manter e adicionar regras dentro do `before.rules` do Docker.

**NÃO derrubar:**
- SSH (22 do dono);
- Coolify (porta do painel);
- n8n/PostgreSQL (suas portas/florestas docker não alteradas).

**Verificação após cada alteração:**
```sh
docker ps  # n8n/PostgreSQL/coolify: Up
curl -s http://<ip>:<porta>/api/health  # do IP do dono → DEVE falhar (origem fechada)
# pela Cloudflare → DEVE responder (tunnel ou proxy)
```

**Se falhar:** reversão iptables (remover as regras adicionadas); se perder SSH → Oracle Console Connection; se os containers pararem → **NÃO reiniciar às cegas** — verificar `docker logs` e a rede.
