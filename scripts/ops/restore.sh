#!/bin/sh
# scripts/ops/restore.sh — recuperação do volume de dados (Fase 05, E9; docs/25).
# POSIX sh. Extrai um tar.gz do backup com validação FAIL-CLOSED:
#
#   1. checksum OBRIGATÓRIO (sem .sha256 companion = RECUSADO);
#   2. tar listado e VALIDADO antes de extrair: só arquivos/diretórios
#      REGULARES sob `data/` — qualquer symlink/hardlink/device/absoluto/
#      traversal RECUSADO (backup adversarial não vira ataque no host);
#   3. cada modalidade exige o PAR draws.json+meta.json COM sha256 no
#      manifesto conferido (meta sem sha256 válido = RECUSADO) e ao menos as
#      modalidades habilitadas presentes;
#   4. verify PROFUNDO pela CLI é OBRIGATÓRIO: se a CLI não puder rodar,
#      RECUSA (nunca usa backup não-verificado para recuperar — docs/13
#      reauditoria M-2/restore);
#   5. destino NOVO por padrão (nunca sobrescreve; o dono troca manualmente
#      sob quiescência, docs/25 §5).
#
# Uso:
#   sh scripts/ops/restore.sh <portal-data-<data>.tar.gz> [--out <dir>] [--force-verify <path-cli>]
# Env:
#   VERIFY_CLI   caminho da CLI compilada (default: dist/cli/scripts/ingest.js no repo atual)

set -u

# Modalidades habilitadas OBRIGATÓRIAS no restore (mesma lista do backup.sh;
# sincronizada — ver REQUIRED_MODALITIES no topo de backup.sh):
REQUIRED_MODALITIES="megasena lotofacil quina lotomania"

TARBALL=${1:-}
OUT=$(mktemp -d "${TMPDIR:-/tmp}/portal-restore.XXXXXX")
case "${2:-}" in
  --out) OUT=${3:-$OUT} ;;
  --force-verify) VERIFY_CLI=${3:-} ;;
esac
mkdir -p "$OUT"

VERIFY_CLI=${VERIFY_CLI:-dist/cli/scripts/ingest.js}

if [ -z "$TARBALL" ] || [ ! -f "$TARBALL" ]; then
  echo "uso: sh scripts/ops/restore.sh <portal-data-<data>.tar.gz> [--out <dir>]" >&2
  exit 64
fi

# 1) checksum OBRIGATÓRIO (fail-closed; sem .sha256 = recusa)
if [ ! -f "$TARBALL.sha256" ]; then
  echo "restore: SEM $TARBALL.sha256 — backup sem checksum é RECUSADO (fail-closed)" >&2
  exit 3
fi
expected=$(awk '{print $1}' "$TARBALL.sha256")
if [ -z "$expected" ]; then
  echo "restore: $TARBALL.sha256 vazio — RECUSADO" >&2
  exit 3
fi
actual=$(sha256sum "$TARBALL" 2>/dev/null | awk '{print $1}' \
      || shasum -a 256 "$TARBALL" 2>/dev/null | awk '{print $1}')
if [ "$expected" != "$actual" ]; then
  echo "restore: CHECKSUM DIVERGE — tar corrompido; ABORTADO" >&2
  exit 3
fi
echo "restore: checksum OK"

# 2) listagem validada ANTES de extrair (backup adversarial não confinado = recusa)
tar -tzf "$TARBALL" > "$OUT/.listing" || exit 3
# só entradas sob `data/`; nada absoluto, nada traversal:
if grep -qvE '^data/' "$OUT/.listing"; then
  echo "restore: tar com entrada FORA de data/ — RECUSADO" >&2
  exit 3
fi
if grep -qE '(^|/)\.\.(/|$)|^/' "$OUT/.listing"; then
  echo "restore: tar com caminhos absolutos/traversal — RECUSADO" >&2
  exit 3
fi
# tipo de entrada: `tar -tv` — 1º char d=dir, -=arquivo regular; QUALQUER
# symlink/hardlink/device (l, h, c, b, p) = RECUSADO:
tar -tvzf "$TARBALL" > "$OUT/.types" || exit 3
bad_type=$(awk '{c=substr($1,1,1); if (c != "-" && c != "d") {print; exit}}' "$OUT/.types")
if [ -n "$bad_type" ]; then
  echo "restore: tar contém entrada NÃO regular (symlink/hardlink/device) — RECUSADO: $bad_type" >&2
  exit 3
fi

# 3) extração num destino NOVO (--out preexistente NÃO é limpo: recusa)
if [ -e "$OUT/data" ]; then
  echo "restore: $OUT/data já existe — informe --out NOVO (nada é sobrescrito)" >&2
  exit 64
fi
tar -xzf "$TARBALL" -C "$OUT" || exit 3

# 3b) modalidades habilitadas obrigatórias (nunca restaurar menos que o mínimo)
for mod in $REQUIRED_MODALITIES; do
  if [ ! -f "$OUT/data/$mod/draws.json" ] || [ ! -f "$OUT/data/$mod/meta.json" ]; then
    echo "restore: modalidade habilitada AUSENTE no backup: $mod — RECUSADO" >&2
    exit 3
  fi
done

# 3c) validação estrutural: PAR + sha256 do manifesto OBRIGATÓRIOS
fail=0
for dir in "$OUT"/data/*/; do
  [ -d "$dir" ] || continue
  mod=$(basename "$dir")
  if [ ! -f "$dir/draws.json" ] || [ ! -f "$dir/meta.json" ]; then
    echo "restore: $mod INCOMPLETO (falta draws.json/meta.json) — RECUSADO" >&2
    fail=1
    continue
  fi
  # sha256 do manifesto é OBRIGATÓRIO (meta sem sha256 válido = recusa):
  expected=$(node -e "
    const fs = require('fs');
    let m;
    try { m = JSON.parse(fs.readFileSync(process.argv[1], 'utf8')); } catch { console.log(''); process.exit(0); }
    if (m && typeof m.sha256 === 'string') console.log(m.sha256);
  " "$dir/meta.json" 2>/dev/null || echo "")
  if [ -z "$expected" ]; then
    echo "restore: $mod meta.json SEM sha256 válido — RECUSADO" >&2
    fail=1
    continue
  fi
  actual=$(sha256sum "$dir/draws.json" 2>/dev/null | awk '{print $1}' \
        || shasum -a 256 "$dir/draws.json" 2>/dev/null | awk '{print $1}')
  if [ "$expected" != "$actual" ]; then
    echo "restore: $mod sha256 do manifesto DIVERGE — RECUSADO" >&2
    fail=1
  fi
done
if [ "$fail" != "0" ]; then
  echo "restore: backup INVÁLIDO — nada é trocado; procure o backup anterior" >&2
  exit 3
fi

# 4) verify PROFUNDO pela CLI é OBRIGATÓRIO (fail-closed: sem CLI que rode =
#    RECUSA — nunca use backup não-verificado para recuperar; docs/13)
if [ ! -f "$VERIFY_CLI" ]; then
  echo "restore: CLI de verify NÃO ENCONTRADA ($VERIFY_CLI) — RECUSADO (rode do repo com dist/cli compilado ou passe --force-verify <caminho>)" >&2
  exit 3
fi
for dir in "$OUT"/data/*/; do
  mod=$(basename "$dir")
  node "$VERIFY_CLI" verify --lottery="$mod" --data-dir="$OUT/data" \
    >/dev/null 2>&1 && echo "restore: verify OK ($mod)" \
    || { echo "restore: verify FALHOU ($mod) — RECUSADO" >&2; fail=1; }
done
if [ "$fail" != "0" ]; then
  echo "restore: backup NÃO VERIFICADO — nada é trocado" >&2
  exit 3
fi

# 5) o resto é MANUAL e do dono (quiescência primeiro):
cat <<PASSOS

restore: extraído, verificado e validado em: $OUT/data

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

exit 0
