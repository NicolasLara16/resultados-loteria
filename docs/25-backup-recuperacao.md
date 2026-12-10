# 25 — Backup e recuperação (Fase 05, E9)

> Responsável: **op-logica** · 2026-12-10 · Ferramentas: `scripts/ops/backup.sh` e `scripts/ops/restore.sh` (POSIX sh, testados — §6). Rodam NO HOST da VPS via cron; o DONO executa os passos manuais.

## 1. O que é backup (e o que NÃO é)

| Item | É backup? | Como reconstruir |
|---|---|---|
| **`DATA_DIR`** (`.data`: snapshots draws.json+meta.json, status.json) | **SIM** — é o único estado próprio | `backup.sh` (§2); e é **reconstrutível pela fonte** (backfill, D30/D36/D71) caso o backup se perca — os dados são públicos |
| Configuração NÃO secreta (compose de referência, .env.example, regras Cloudflare) | **SIM** (leve, versionada no repo + cópia externa) | repo Git + exportação manual (§4) |
| **Variáveis/segredos** (SITE_URL real, webhook, credenciais rclone, senha Coolify) | **NÃO** — vivem no cofre do dono (Coolify env marked secret / gerenciador de senhas) | Inventário manual do dono (docs/21 §9); nunca no repo (docs/04/06) |
| Código/imagem | **NÃO** (reconstruído do Git; imagem no registry local/da VPS) | `git clone` + build multi-arch (D68) |
| n8n / PostgreSQL e outros serviços existentes | **FORA DE ESCOPO** (têm backup próprio do dono; este portal não os toca — E1) | responsabilidade do serviço |

## 2. O backup (scripts/ops/backup.sh)

- **O que faz**: copia atômica de `$DATA_DIR` → staging; **trava** se capturar `.lock` ativo (escrita no meio — ABORTA e pede `--pause-worker`); `tar.gz` datado + **sha256**; **retenção rotativa** (`BACKUP_KEEP`, default 7); cópia externa **opcional** via rclone (`RCLONE_REMOTE` configurado pelo dono — o `rclone config` fica FORA do repo; nunca credenciais aqui).
- **Consistência (docs/09/17)**: os pares `draws.json`+`meta.json` são gravados por **tmp+rename** (D23) e validados por sha256 na leitura; para captura sem escrita concorrente, use `--pause-worker` (`docker stop` do ingest-worker + start no fim — o app continua no ar).
- **Cron sugerido** (diário, madrugada):
```cron
30 4 * * * BACKUP_DIR='/var/backups/portal-loterias' DATA_DIR='/caminho/do/volume/data' sh /caminho/scripts/ops/backup.sh >> /var/log/portal-backup.log 2>&1
```

## 3. RPO/RTO (objetivos para o MVP)

| Cenário | RPO (perda máx.) | RTO (tempo p/ voltar) | Como |
|---|---|---|---|
| Corrupção de snapshot detectada (health degraded, D23) | ~0 (fail-closed; nada corrompido é publicado) | minutos | restaurar backup (§5) ou backfill refaz |
| Disco/volume perdido | ≤ 24 h (1 backup diário) | ≤ 1 h | restore (§5) + verify + swap do volume |
| VPS inteira perdida (falha total) | ≤ 24 h | **horas** (depende do dono) | novo servidor (docs/26) + restore + DNS/CDN re-apontados |
| Fonte bloqueada (anti-bot, D69) | 0 (site segue com último válido, D10) | n/a (6 h de circuito) | monitoramento (docs/24) avisa; nada a restaurar |

## 4. Cópia FORA da VPS (opções gratuitas — escolha do DONO, nada contratado aqui)

1. **PC do dono**: `scp`/`rsync` do diretório de backups para a máquina pessoal (cron manual ou agendado). Mais simples e gratuito.
2. **rclone para armazenamento gratuito**: o `backup.sh` já copia para `RCLONE_REMOTE` se configurado — o dono cria o remote uma vez (ex.: Google Drive pessoal via rclone, ou qualquer storage que já tenha) com `rclone config` **no host**; as credenciais ficam no `rclone.conf` do host, **nunca no repo**.
3. **Repositório Git**: os snapshots NÃO vão para o Git (volume fora do repo, docs/06); só configs e código.
*Limites de qualquer serviço gratuito devem ser verificados no site oficial na data de uso (docs/27).*

## 5. Restauração passo a passo (donos executam)

1. **Quiescência**: `docker stop <ingest-worker>` (nada escrevendo durante o swap).
2. **Validar o backup**:
```sh
sh scripts/ops/restore.sh /var/backups/portal-loterias/<portal-data-...>.tar.gz --out /tmp/portal-restore
```
   O script confere checksum, recusa tar com traversal, valida o par draws/meta **e roda `verify` da CLI** (exit 0 = ok; exit 3 = não troque, use o backup anterior).
3. **Troca do volume** (comando exato impresso pelo script no fim — usa o volume nomeado do compose E1):
```sh
docker run --rm -v "<dir-extraido>/data":/new -v portal-loterias_app-data:/to alpine sh -c 'cp -a /new/. /to/'
```
4. **Voltar**: `docker start <ingest-worker>` (o app não precisa parar — lê o volume a cada request/ISR).
5. **Provar**: `curl -s https://<dominio>/api/health` (espera `ok` e sem `unknown` nas 4 modalidades) e conferir uma página.
6. **Em falha**: repetir com o backup anterior (retenção de 7 cobre 7 dias).

### Teste de restauração (o DONO executa, uma vez antes do go-live — docs/21 §9)
- Rodar o fluxo §5 inteiro **num volume de teste** (não o de produção) e conferir `/api/health`. Registrar data/resultado no checklist de go-live.

## 6. Rollback de release

- Coolify: **Deploy** → selecionar a **tag/commit anterior** da imagem (a release é visível no `/api/health` `release.gitSha`, E1) → redeploy → verificar health.
- O volume de dados NÃO regrediu (não é afetado por rollback de código); se um release novo corrompeu dados, aplicar §5.

## 7. Falha total da VPS

1. Provisionar novo servidor/OS (ou migrar — docs/26).
2. Instalar Coolify (ou docker + compose de referência E1).
3. Restaurar `.data` (§5) e as envs do cofre.
4. Reapontar o DNS/Cloudflare para a nova origem (docs/21 §1) e repetir o checklist de borda (HSTS, WAF, rate limit).
5. Rodar docs/22 (matriz) de novo como fumaça pós-recuperação.

## 8. Do que NÃO fazer

- **Nunca** restaurar por cima de um snapshot com `.lock` ativo (quiescência primeiro — docs/09 §4.4).
- **Nunca** rodar `backup.sh` contra `.data/` do repositório de desenvolvimento.
- **Nunca** colocar credenciais (rclone/Coolify) neste repo.
