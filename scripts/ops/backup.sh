#!/bin/sh
# scripts/ops/backup.sh — backup do volume de dados (Fase 05, E9; docs/25).
# POSIX sh; roda NO HOST da VPS (cron). O que faz:
#   1. copia ATÔMICO do $DATA_DIR para um diretório temporário (cp -R; os
#      pares draws.json/meta.json são gravados por tmp+rename na origem, D23);
#   2. opcionalmente PAUSA o ingest-worker (docker stop) para captura sem
#      escrita concorrente (--pause-worker; o app não é parado);
#   3. tar.gz + sha256 com nome datado; RETENÇÃO rotativa (BACKUP_KEEP);
#   4. opcional: copia para remote do rclone (RCLONE_REMOTE, configurado
#      pelo DONO fora do repo — rclone config é segredo, docs/25 §4).
# NUNCA roda contra .data/ do repositório; NUNCA inclui segredos.
#
# Uso:
#   BACKUP_DIR=/caminho/backups DATA_DIR=/caminho/volume/data sh scripts/ops/backup.sh
# Env:
#   BACKUP_DIR        destino (default /var/backups/portal-loterias)
#   DATA_DIR          volume de dados (default /app/data)
#   BACKUP_KEEP       quantos backups manter (default 7; rotação)
#   WORKER_CONTAINER  nome/label do container do worker p/ --pause-worker
#   RCLONE_REMOTE     ex. "gdrive:portal-backups" (opcional; rclone config é do dono)

set -u

# Modalidades habilitadas OBRIGATÓRIAS no backup (mesma lista do restore.sh;
# sincronizada — ver REQUIRED_MODALITIES no topo de restore.sh):
REQUIRED_MODALITIES="megasena lotofacil quina lotomania"

BACKUP_DIR=${BACKUP_DIR:-/var/backups/portal-loterias}
DATA_DIR=${DATA_DIR:-/app/data}
BACKUP_KEEP=${BACKUP_KEEP:-7}
WORKER_CONTAINER=${WORKER_CONTAINER:-}
RCLONE_REMOTE=${RCLONE_REMOTE:-}
PAUSE_WORKER=0
case "${1:-}" in
  --pause-worker) PAUSE_WORKER=1 ;;
esac

if [ ! -d "$DATA_DIR" ]; then
  echo "backup: DATA_DIR não existe: $DATA_DIR" >&2
  exit 2
fi

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
WORKDIR=$(mktemp -d "${TMPDIR:-/tmp}/portal-backup.XXXXXX")
TARBALL="$BACKUP_DIR/portal-data-$STAMP.tar.gz"

paused=0
cleanup() {
  if [ "$paused" = "1" ] && [ -n "$WORKER_CONTAINER" ]; then
    docker start "$WORKER_CONTAINER" >/dev/null 2>&1 || true
  fi
  rm -rf "$WORKDIR"
}
trap cleanup EXIT INT TERM

# Permissões FECHADAS (M-2/E9 da reauditoria): staging e tar legíveis só pelo dono.
umask 077 || {
  echo "backup: umask 077 FALHOU — ABORTADO (arquivos de backup precisam de 0600/0700)" >&2
  exit 2
}

if [ "$PAUSE_WORKER" = "1" ]; then
  if [ -z "$WORKER_CONTAINER" ]; then
    echo "backup: --pause-worker exige WORKER_CONTAINER" >&2
    exit 2
  fi
  docker stop "$WORKER_CONTAINER" >/dev/null 2>&1 || {
    echo "backup: docker stop do worker FALHOU — ABORTADO (não copie com escrita concorrente)" >&2
    exit 2
  }
  paused=1
  echo "backup: worker PAUSADO (consistência garantida)"
fi

# 1) cópia para staging fora do volume. NÃO é snapshot atômico por si: a
#    garantia de consistência vem da VALIDAÇÃO do par na cópia (abaixo) ou da
#    pausa do worker. A validação é OBRIGATÓRIA em ambos os casos.
cp -R "$DATA_DIR" "$WORKDIR/data" || exit 2

# trava de consistência 1: lock ativo na CÓPIA = escrita foi capturada no meio
if find "$WORKDIR/data" -name '.lock' -print -quit 2>/dev/null | grep -q .; then
  echo "backup: lock ativo capturado na cópia — snapshot possivelmente inconsistente; ABORTADO (rode com --pause-worker)" >&2
  exit 3
fi

# trava de consistência 2: valida CADA par draws.json/meta.json pelo sha256
# do manifesto na CÓPIA (fecha a janela cp(draws)/cp(meta) sem pausa).
# FAIL-CLOSED (fecho reauditoria): par AUSENTE, meta SEM sha256 ou DIVERGÊNCIA
# = ABORTA — nenhum tar é publicado (um backup irrestaurável não é backup).
# As 4 modalidades HABILITADAS são OBRIGATÓRIAS (mesma lista do restore.sh;
# sincronizada em REQUIRED_MODALITIES no topo de AMBOS os scripts):
consistency_fail=0
checked=0
for mod in $REQUIRED_MODALITIES; do
  dir="$WORKDIR/data/$mod/"
  if [ ! -d "$dir" ] || [ ! -f "$dir/draws.json" ] || [ ! -f "$dir/meta.json" ]; then
    echo "backup: modalidade habilitada AUSENTE ou SEM PAR completo: $mod — ABORTADO (não publica tar)" >&2
    consistency_fail=1
    continue
  fi
  expected=$(node -e "
    const fs = require('fs');
    let m;
    try { m = JSON.parse(fs.readFileSync(process.argv[1], 'utf8')); } catch { console.log(''); process.exit(0); }
    if (m && typeof m.sha256 === 'string' && m.sha256.length > 0) console.log(m.sha256);
  " "$dir/meta.json" 2>/dev/null || echo "")
  if [ -z "$expected" ]; then
    echo "backup: $mod meta.json SEM sha256 na cópia — ABORTADO (não publica tar)" >&2
    consistency_fail=1
    continue
  fi
  actual=$(sha256sum "$dir/draws.json" 2>/dev/null | awk '{print $1}' \
        || shasum -a 256 "$dir/draws.json" 2>/dev/null | awk '{print $1}')
  if [ "$expected" != "$actual" ]; then
    echo "backup: PAR INCONSISTENTE capturado em $mod (draws/meta divergem) — ABORTADO (rode com --pause-worker)" >&2
    consistency_fail=1
    continue
  fi
  checked=$((checked + 1))
done
if [ "$checked" -eq 0 ] 2>/dev/null; then
  echo "backup: NENHUM par validado na cópia — ABORTADO (não publica tar)" >&2
  consistency_fail=1
fi
if [ "$consistency_fail" != "0" ]; then
  exit 3
fi

mkdir -p "$BACKUP_DIR"
chmod 0700 "$BACKUP_DIR" 2>/dev/null || {
  echo "backup: chmod 0700 do BACKUP_DIR FALHOU — ABORTADO (arquivos de backup precisam de 0700)" >&2
  exit 2
}

# 2) tar.gz + checksum (arquivos 0600 via umask 077)
tar -czf "$TARBALL" -C "$WORKDIR" data || exit 2
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "$TARBALL" | awk '{print $1}' > "$TARBALL.sha256"
elif command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "$TARBALL" | awk '{print $1}' > "$TARBALL.sha256"
fi
chmod 0600 "$TARBALL" "$TARBALL.sha256" 2>/dev/null || {
  echo "backup: chmod 0600 do tar/checksum FALHOU — ABORTADO (removendo o parcial)" >&2
  rm -f "$TARBALL" "$TARBALL.sha256"
  exit 2
}
if [ ! -s "$TARBALL.sha256" ]; then
  echo "backup: checksum VAZIO/ausente — ABORTADO (removendo o parcial)" >&2
  rm -f "$TARBALL" "$TARBALL.sha256"
  exit 2
fi

size=$(du -k "$TARBALL" | awk '{print $1}')
echo "backup: OK $TARBALL (${size} KB; sha256=$(cat "$TARBALL.sha256" 2>/dev/null || echo '-'))"

# 3) retenção rotativa (mantém os BACKUP_KEEP mais recentes)
if [ "$BACKUP_KEEP" -gt 0 ] 2>/dev/null; then
  ls -1t "$BACKUP_DIR"/portal-data-*.tar.gz 2>/dev/null | awk -v keep="$BACKUP_KEEP" 'NR > keep' | while IFS= read -r old; do
    rm -f "$old" "$old.sha256"
  done
fi

# 4) cópia externa OPCIONAL (rclone; remote configurado pelo dono fora do repo)
if [ -n "$RCLONE_REMOTE" ] && command -v rclone >/dev/null 2>&1; then
  rclone copy "$TARBALL" "$RCLONE_REMOTE" >/dev/null 2>&1 \
    && echo "backup: rclone OK → $RCLONE_REMOTE" \
    || echo "backup: rclone FALHOU (backup local permanece)" >&2
fi

exit 0
