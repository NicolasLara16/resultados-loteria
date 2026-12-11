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
2. Instalar `cloudflared` (binário único, sem daemon). **A VPS Oracle é ARM64 (Ampere)** — o binário correto é `cloudflared-linux-arm64`, NÃO `cloudflared-linux-amd64` (tabela oficial de downloads: <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/>):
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
