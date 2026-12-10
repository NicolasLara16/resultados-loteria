# 27 — Custos da stack (Fase 05, E11)

> Responsável: **op-logica** · 2026-12-10 · Regra: **NÃO afirmar preço que não foi conferido** — onde não há fonte confirmada no repo, marca-se "**verificar no site oficial na data**". Base citável HOJE: docs/18 §2.5/§2.7 (Oracle Always Free, 2 OCPU/12 GB), docs/21 (Cloudflare free: WAF/rate limit com 1 regra), docs/24 §4, docs/26 §5. Nada foi contratado até 2026-12-10 (D72: deploy depende de decisão do dono).

## 1. Limites gratuitos dos serviços usados/previstos

| Serviço | Uso do portal | O que o plano gratuito cobre (citado nos docs) | "Verificar no site oficial na data" |
|---|---|---|---|
| **Oracle Cloud — Always Free** | VPS Ampere (arm64) | docs/18 §2.5/§2.7: Always Free com OCPU arm64/24 GB free; o portal usa **2 OCPU/12 GB** | Cotas exatas e condição de reivindicação/retenção do Always Free (utilização mínima, home region) — **verificar em oracle.com/cloud/free** |
| **Cloudflare (plano Free)** | CDN/WAF (D72) | docs/21 §5: rate limiting com **1 regra** no plano gratuito; proxy/SSL/Bypass/Cache Rules usados em §1-§6 | Teto de regras WAF/Rate limiting, Health Checks e requisições — **verificar em cloudflare.com** |
| **Coolify (self-host)** | Deploy/gerência | Software open source hospedado NA PRÓPRIA VPS (sem cobrança do produto) | Recursos que o próprio Coolify consome (CPU/disco nas atualizações) |
| **GitHub (repo/CI)** | Git + Actions (D68 multi-arch, lint/test) | docs/24 §4: Actions **2.000 min/mês** no plano Free para repositório PRIVADO (números citados no docs/24) | Minutes atuais por runner (o job arm64 nativo pode custar multiplicador de minutos) — **verificar em github.com/billing** |
| **Domínio** | DNS canônico (D62) | — | Anuidade por registrador — **verificar no registrador escolhido** |
| **Certificado TLS** | Let's Encrypt / cert de origem CF (docs/21 §1.2) | Gratuito (Let's Encrypt) | Limites de emissão — **verificar em letsencrypt.org** |
| **Armazenamento de backup (opcional)** | rclone para o destino escolhido pelo dono | docs/25 §4: PC do dono / storage que o dono JÁ tenha | Cota/egress do escolhido — **verificar no provedor escolhido** |

## 2. Recursos FATURÁVEIS a evitar (riscos de custo)

| Risco | Como evitar | Referência |
|---|---|---|
| Oracle: ultrapassar o Always Free (ou perder a elegibilidade por baixa utilização) | 2 OCPU/12 GB é DENTRO do free; **não** escalar shape sem decisão do dono; vigiar disco (docs/24 §1) | docs/18 §2.7; D72 |
| Cloudflare: plano pago | A regra única gratuita (R1) cobre `/api/*` + conferidor (docs/21 §5); não contratar WAF pago sem decisão | docs/21 §5 |
| Cloudflare: recursos "quase-ilimitados" que cobram excedente (ex.: Workers/Functions, Argo) | Nenhum Worker/Function no design (docs/21 §2: tudo que injeta script está DESLIGADO) | docs/21 §2 |
| GitHub Actions: minutos (repo privado) | CI enxuto; D68 roda build arm64 **sem push/deploy** e como job sob demanda no aceite — vigiar billing mensal | docs/24 §4; D68 |
| Transferência/egress de backup | Backup local + cópia externa 1×/dia (docs/25 §2) — volume pequeno (snapshots < 1 MB/modalidade hoje) | docs/25 |
| **Disco da VPS** | Retenção de 7 backups + logs rotativos (E1/E9) — o maior consumidor é o `.next` do build (fazer build em stage, não no runner) | E1; docs/25 |

## 3. Impacto na infra que JÁ existe na VPS (n8n/PostgreSQL)

- A stack do portal é **isolada** (rede `portal-internal` própria, volumes próprios — E1): **zero alteração** nas redes/volumes/portas dos serviços existentes.
- Compartilha apenas: CPU/RAM/disco físicos da VPS. Previsão do portal: web 1 GB (limite, RSS mediu ~319 MB máx — docs/20 §7) + worker 256 MB + ISR cache + backups ≤ 7×(vários MB). Folga do Always Free (24 GB RAM / 4 OCPU) deve comportar os dois lados; **monitorar com docs/24 §1** (disk/RAM/load incluem o efeito combinado).
- Risco de vizinho barulhento (CPU compartilhada): o L2/L3/L5 na VPS real (D72) deve rodar com os serviços existentes ativos, para medir o efeito combinado de verdade.

## 4. Estimativa mensal da stack (cenário atual, com as escolhas de referência)

| Item | Custo mensal | Base |
|---|---|---|
| VPS Oracle Always Free (2 OCPU/12 GB arm64) | **US$ 0** | docs/18 §2.5 (Always Free) — condição: conferir na Oracle |
| Cloudflare Free (CDN/WAF) | **US$ 0** | docs/21 §5 (1 regra de rate limit no plano free) |
| Coolify self-host | **US$ 0** | open source na própria VPS |
| Certificado TLS (Let's Encrypt) | **US$ 0** | docs/21 §1.2 |
| GitHub (repo privado + Actions) | **US$ 0** se dentro das 2.000 min/mês | docs/24 §4 — vigiar billing |
| Domínio | **verificar no registrador na data** (tipicamente poucos US$/ano, cobrança ANUAL) | sem fonte confirmada no repo |
| Backup externo | **US$ 0** se for PC do dono / storage já pago pelo dono | docs/25 §4 |
| **TOTAL estimado** | **US$ 0/mês** com os planos gratuitos acima (± domínio anual e eventuais excedentes de Actions) | — |

> **Nunca escalar sem decisão do dono**: qualquer item acima pode sair do gratuito (upgrade de plano, shape maior, plano Cloudflare pago) — aí entra em docs/21 §9 como decisão de dono, com o custo novo registrado AQUI (§4) antes da contratação.

## 5. Gatilhos de revisão

- **Mensal**: `audit:gate` (D25), billing do GitHub, disco da VPS (docs/24).
- **Antes do go-live (D72)**: repetir L2/L3/L5 na VPS arm64 atrás da CDN — se não cumprir as metas de docs/18 §2.7 com 2 réplicas, o plano de mitigação (§4 do docs/18: réplicas extras/CPU maior) tem **custo** e vai para decisão do dono com o número real medido.
- **A cada nova contratação**: atualizar §1/§4 com a fonte e a data (regra do docs/26 §1: não inventar número).
