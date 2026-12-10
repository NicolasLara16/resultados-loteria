# 24 — Monitoramento leve (Fase 05, E6)

> Responsável: **op-logica** · 2026-12-10 · Ferramenta: `scripts/ops/monitor.sh` (POSIX sh, testado — §4). Nada aqui contratável; tudo executável pelo DONO. Complemento de docs/21 §9 (checklist de go-live) e docs/25 (backup/recuperação).

## 1. O que medir e por quê

| Métrica | De onde | Limiar WARN (default) | Limiar CRIT (default) | Por quê |
|---|---|---|---|---|
| Disco do volume de dados (`df` em `DATA_DIR`) | monitor.sh | ≥ 80% | ≥ 90% | disco cheio quebra snapshot/ISR (D23); em `df -Pm` |
| RAM (Linux `/proc/meminfo`: `(total − available)/total`) | monitor.sh | ≥ 80% | ≥ 90% | docs/18 §2.7: RSS mediu ~319 MB máx (docs/20 §7); 2 GB de limite por container |
| CPU/load (load1 vs `nproc`) | monitor.sh | load1 > 2× CPU | load1 > 4× CPU | docs/20 §7: 1 núcleo satura em ~400 rps; picos do conferidor |
| Containers do projeto (`docker ps` por label `com.docker.compose.project=portal-loterias`) | monitor.sh | algum `unhealthy` | < 2 rodando | esperado: **app + ingest-worker** (docs/17 §6, E1) |
| `/api/health` | `curl` | `degraded` | inacessível/unparseable | docs/17 §2.4: `degraded` = ingestão atrasada ou fonte failing (o container NUNCA cai por isso) |
| Uma página (`GET /mega-sena`) | `curl` | — | ≠ 200 | prova a entrega HTML de verdade, não só o health JSON |
| Idade da última atualização (maior `lastSuccessAt` de `DATA_DIR/<id>/status.json`) | monitor.sh (via `node`) | > 90 min | > 6 h | docs/17 §2.5: janela 20h-23h59; atraso longo = worker morto ou fonte bloqueada (D69) |
| Certificado TLS (`openssl s_client`) | monitor.sh | ≤ 21 dias | ≤ 7 dias | docs/21 §1.5: renovação (Let's Encrypt/cert de origem) não pode expirar |

## 2. Como rodar

```sh
# no host da VPS (não dentro dos containers), cron a cada 5 min:
HOST=https://<dominio> \
DATA_DIR=/caminho/do/volume/data \
ALERT_WEBHOOK_URL='https://<webhook-do-dono>' \
sh /caminho/scripts/ops/monitor.sh
```

- Saída: **uma linha JSON** `{level, ts, disk, ram, load1, cpus, containers, health, page, ingestAgeMin, certDaysLeft}`.
- **Exit code**: `0` = ok, `1` = warn, `2` = crit — o cron/camada externa pode agir por exit code.
- **Alerta opcional**: com `ALERT_WEBHOOK_URL` definido, faz `POST` com `{text}` quando `level != ok` (ex.: webhook do **n8n que já roda na VPS** — sem stack nova; a URL vem do cofre do dono, **nunca no repo**).
- **Consumo**: 3-4 processos curtos (curl/openssl/awk) a cada 5 min — desprezível.
- Privacidade: a saída **nunca** contém IP, aposta ou segredo (docs/04).

### Crontab pronta (5 min, silenciosa quando ok)

```cron
*/5 * * * * HOST='https://<dominio>' DATA_DIR='/caminho/do/volume/data' ALERT_WEBHOOK_URL='<webhook-do-dono>' sh /caminho/scripts/ops/monitor.sh >> /var/log/portal-monitor.log 2>&1
```

(Opcional: alertar só em warn/crit é o comportamento do script — o `curl` só dispara quando `level != ok`.)

## 3. Uptime externo gratuito (instruções manuais — o dono executa)

Escolher **um** (ou dois, por redundância geográfica):

**UptimeRobot (free):**
1. Criar conta em uptimerobot.com (plano Free: 50 monitors, intervalo de 5 min).
2. Add New Monitor → tipo **HTTP(s)** → Name `Portal /api/health` → URL `https://<dominio>/api/health` → intervalo 5 min.
3. Segundo monitor: **Keyword** em `https://<dominio>/mega-sena` com keyword `"Mega-Sena"` (prova HTML de verdade, não só 200).
4. Alertas: Settings → Alert-Contact (e-mail/Telegram/Slack do dono).
*Verificar limites/condições atuais no site oficial na data de contratação.*

**Cloudflare Health Checks (se/plano disponível):**
1. No dashboard da Cloudflare → domínio → **Health Checks** → Create.
2. URL `https://<dominio>/api/health`, método GET, intervalo mínimo do plano, regiões próximas ao Brasil (GRU/EZE).
3. Notificações via Notifications do Cloudflare (e-mail).
*Disponibilidade/teto do recurso varia por plano — verificar no painel na data.*

**Notificações do Coolify:** ativar em Settings → Notifications (e-mail/Discord/Telegram) para **falha de deploy** e **falha de Scheduled Task** (docs/00 §7). Isso cobre "o deploy quebrou" e "o cron de ingestão falhou" — o monitor.sh cobre "o site está degradado agora".

## 4. O que olhar para recursos FATURÁVEIS (limites e cuidados)

| Recurso | Limite relevante | O que vigiar |
|---|---|---|
| **VPS Oracle Always Free** | 4 OCPU arm64/24 GB (sempre grátis, com condição de utilização); disco 200 GB total free | O portal usa **2 OCPU/12 GB** previstos (docs/18 §2.7) — NÃO esgotar a cota que os serviços existentes (n8n/PostgreSQL) já usam; monitorar disco (§1) |
| **Cloudflare free** | Requests ilimitados p/ proxy; Bandwidth ilimitada; WAF/Rate Limit: 1 regra free | A regra única free (R1: 60 req/min em `/api/*` e conferidor) cobre o essencial; não ativar plano pago sem decisão do dono |
| **Coolify self-host** | Sem cobrança (open source na própria VPS) | Atualizações do Coolify consomem CPU/disco momentaneamente — evitar no pico |
| **GitHub free (privado)** | Actions: 2.000 min/mês (plano free, repo privado) | CI (lint/test/build) consome minutos; D68 (arm64 com runner nativo) pode consumir mais — vigiar o billing e registrar desvio |
| **Domínio** | ~US$ 10-12/ano (renovação) | Renovação automática ligada no registrar; monitor de certificado (§1) cobre o TLS, não o domínio |
*Valores citados são os publicados nas datas indicadas nos docs; SEMPRE verificar no site oficial na data de contratação (docs/27 §3).*

## 5. Teste do script (feito nesta entrega)

- `bash -n scripts/ops/monitor.sh` → sintaxe OK (POSIX; sem bashismo).
- Execução simulada (Windows/Git Bash) com `DATA_DIR` de teste e `status.json` fake: JSON válido, `ingestAgeMin` numérico (idade de ~1 dia), exit **2** (crit correto, pois sem `HOST` o health é `unreachable` — e o `docker ps` local não tem os containers do projeto). `shellcheck` não estava disponível nesta máquina; no VPS recomenda-se rodar `shellcheck scripts/ops/monitor.sh` uma vez antes do primeiro cron.
- No Linux real: `/proc/meminfo`, `/proc/loadavg` e `date -d` preenchem RAM/load/certificado (o Windows/Git Bash não os tem — `null` é o comportamento correto nesses campos quando indisponíveis).
