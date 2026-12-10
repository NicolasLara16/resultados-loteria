#!/bin/sh
# scripts/ops/restore.sh — recuperação do volume de dados (Fase 05, E9; docs/25).
# POSIX sh. Extrai um tar.gz do backup, VALIDA a estrutura (cada modalidade
# com draws.json + meta.json + sha256 do manifesto) e a INTEGRIDADE (verify
# da CLI quando executável). NUNCA apaga o DATA_DIR atual: prepara um
# diretório e imprime os passos finais para o DONO (swap sob quiescência,
# docs/09 §4.2 / docs/17 §6.1).
#
# Uso:
#   sh scripts/ops/restore.sh <arquivo.tar.gz> [--out <dir-destino>]
# Env:
#   VERIFY_CLI   caminho p/ CLI compilada (default: tenta node dist/cli/... verify)

set -u

TARBALL=${1:-}
OUT=$(mktemp -d "${TMPDIR:-/tmp}/portal-restore.XXXXXX")
case "${2:-}" in
  --out) OUT=${3:-$OUT} ;;
esac
mkdir -p "$OUT"

if [ -z "$TARBALL" ] || [ ! -f "$TARBALL" ]; then
  echo "uso: sh scripts/ops/restore.sh <portal-data-<data>.tar.gz> [--out <dir>]" >&2
  exit 64
fi

# 1) checksum (se o .sha256 acompanhar)
if [ -f "$TARBALL.sha256" ]; then
  expected=$(awk '{print $1}' "$TARBALL.sha256")
  actual=$(sha256sum "$TARBALL" 2>/dev/null | awk '{print $1}' \
        || shasum -a 256 "$TARBALL" 2>/dev/null | awk '{print $1}')
  if [ "$expected" != "$actual" ]; then
    echo "restore: CHECKSUM DIVERGE — tar corrompido; ABORTADO" >&2
    exit 3
  fi
  echo "restore: checksum OK"
fi

# 2) extração (sem traversal: tar do GNU lista caminhos; recusar absoluto/..)
tar -tzf "$TARBALL" > "$OUT/.listing" || exit 3
if grep -qE '(^|/)\.\.(/|$)|^/' "$OUT/.listing"; then
  echo "restore: tar com caminhos absolutos/traversal — RECUSADO" >&2
  exit 3
fi
tar -xzf "$TARBALL" -C "$OUT" || exit 3

# 3) validação estrutural: cada modalidade precisa do par + manifesto sha256
fail=0
for dir in "$OUT"/data/*/; do
  [ -d "$dir" ] || continue
  mod=$(basename "$dir")
  if [ ! -f "$dir/draws.json" ] || [ ! -f "$dir/meta.json" ]; then
    echo "restore: $mod INCOMPLETO (falta draws.json/meta.json)" >&2
    fail=1
    continue
  fi
  expected=$(node -e "
    try { const m = JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')); console.log(m.sha256); } catch { console.log(''); }
  " "$dir/meta.json" 2>/dev/null || echo "")
  if [ -n "$expected" ]; then
    actual=$(sha256sum "$dir/draws.json" 2>/dev/null | awk '{print $1}' \
          || shasum -a 256 "$dir/draws.json" 2>/dev/null | awk '{print $1}')
    if [ "$expected" != "$actual" ]; then
      echo "restore: $mod sha256 do manifesto DIVERGE" >&2
      fail=1
    fi
  fi
done
if [ "$fail" != "0" ]; then
  echo "restore: backup INVÁLIDO — nada é trocado; procure o backup anterior" >&2
  exit 3
fi

# 4) integridade profunda pela CLI (verify), quando disponível
if [ -f "dist/cli/scripts/ingest.js" ]; then
  for dir in "$OUT"/data/*/; do
    mod=$(basename "$dir")
    node dist/cli/scripts/ingest.js verify --lottery="$mod" --data-dir="$OUT/data" \
      >/dev/null 2>&1 && echo "restore: verify OK ($mod)" \
      || { echo "restore: verify FALHOU ($mod) — não troque sem investigar" >&2; fail=1; }
  done
fi

# 5) o resto é MANUAL e do dono (quiescência primeiro):
cat <<PASSOS

restore: extraído e validado em: $OUT/data

PASSOS FINAIS (DONO, docs/25 §5 — com quiescência do worker):
  1. Pare o worker:  docker stop <ingest-worker>
  2. Anote/renomeie o volume atual (rollback):
       docker run --rm -v portal-loterias_app-data:/from -v portal-loterias_app-data-old:/to alpine sh -c 'cp -a /from/. /to/ 2>/dev/null || true'
     (ou renomeie o diretório no host)
  3. Copie o backup por cima do volume:
       docker run --rm -v "$OUT/data":/new -v portal-loterias_app-data:/to alpine sh -c 'cp -a /new/. /to/'
  4. Suba o app/worker:  docker start <app> <ingest-worker>
  5. Prove:  curl -s https://<dominio>/api/health   (espera ok)
  6. Em falha: repita com o backup ANTERIOR (docs/25 §5).

PASSOS

[ "$fail" = "0" ] && exit 0 || exit 3
