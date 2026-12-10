#!/bin/sh
# scripts/ops/monitor.sh — monitoramento LEVE do portal (Fase 05, E6).
# POSIX sh (sem bashismo), sem dependências pesadas: sh + curl + docker
# (opcional) + node (já exigido pela stack, docs/06) + openssl (certificado).
# Pensado para cron a cada 5 min no host da VPS: consumo desprezível.
#
# Uso:
#   HOST=https://portal.example DATA_DIR=/caminho/.data sh scripts/ops/monitor.sh
#
# Env (todas opcionais exceto HOST):
#   HOST                 URL base pública (obrigatório p/ /api/health, página e certificado)
#   DATA_DIR             volume de dados (default /app/data; no host: montagem do volume)
#   PROJECT_NAME         filtro dos containers (default: portal-loterias)
#   WARN_DISK_PCT        disco em % (default 80) | CRIT_DISK_PCT (default 90)
#   WARN_LOAD            load1 (default 2x CPU)   | CRIT_LOAD (default 4x CPU)
#   WARN_RAM_PCT         RAM usada % (default 80) | CRIT_RAM_PCT (default 90)
#   WARN_CERT_DAYS       dias p/ vencer (default 21) | CRIT_CERT_DAYS (default 7)
#   MAX_INGEST_AGE_MIN   minutos sem atualização p/ WARN (default 90; docs/17 §2.5)
#   ALERT_WEBHOOK_URL    opcional: POST JSON quando resultado != ok (ex.: webhook
#                        do n8n existente). Fecho da reauditoria M-2/E6: a URL
#                        NUNCA vai no argv (apareceria no `ps` do host) — é lida
#                        por `curl -K -` da stdin. NUNCA no repo.
#   SKIP_DOCKER=1        não consulta docker (host sem socket acessível)
#
# Saída: UMA linha JSON (stdout). Exit: 0 = ok, 1 = warn, 2 = crit.
# Privacidade: NENHUM IP, NENHUMA aposta, NENHUM segredo na saída (docs/04).

set -u

HOST=${HOST:-}
DATA_DIR=${DATA_DIR:-/app/data}
PROJECT_NAME=${PROJECT_NAME:-portal-loterias}
WARN_DISK_PCT=${WARN_DISK_PCT:-80}
CRIT_DISK_PCT=${CRIT_DISK_PCT:-90}
WARN_LOAD=${WARN_LOAD:-}
CRIT_LOAD=${CRIT_LOAD:-}
WARN_RAM_PCT=${WARN_RAM_PCT:-80}
CRIT_RAM_PCT=${CRIT_RAM_PCT:-90}
WARN_CERT_DAYS=${WARN_CERT_DAYS:-21}
CRIT_CERT_DAYS=${CRIT_CERT_DAYS:-7}
MAX_INGEST_AGE_MIN=${MAX_INGEST_AGE_MIN:-90}
ALERT_WEBHOOK_URL=${ALERT_WEBHOOK_URL:-}
SKIP_DOCKER=${SKIP_DOCKER:-0}

LEVEL=0 # 0 ok | 1 warn | 2 crit
raise() {
  # $1 = nível do item (0/1/2): eleva o nível global (nunca abaixa)
  if [ "$1" -gt "$LEVEL" ]; then
    LEVEL=$1
  fi
}

json_escape() {
  # escape mínimo p/ strings montadas por nós (aspas e barra)
  printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

comma() {
  # imprime ", " antes do próximo item se já houver algo no buffer
  if [ "$BUF" != "" ]; then
    BUF="$BUF, "
  fi
}

BUF=""
add() { # add '"key":value'
  comma
  BUF="$BUF$1"
}

# ---------- disco (data volume / root) ----------
DISK_PCT=""
DISK_MOUNT=""
df_line=$(df -Pm "$DATA_DIR" 2>/dev/null | tail -n 1)
if [ -n "$df_line" ]; then
  DISK_PCT=$(printf '%s' "$df_line" | awk '{print $5}' | tr -d '%')
  DISK_MOUNT=$(printf '%s' "$df_line" | awk '{print $6}')
fi
if [ -n "$DISK_PCT" ]; then
  add "\"disk\": { \"mount\": \"$(json_escape "$DISK_MOUNT")\", \"usedPct\": $DISK_PCT }"
  if [ "$DISK_PCT" -ge "$CRIT_DISK_PCT" ] 2>/dev/null; then
    raise 2
  elif [ "$DISK_PCT" -ge "$WARN_DISK_PCT" ] 2>/dev/null; then
    raise 1
  fi
else
  add "\"disk\": null"
  raise 2
fi

# ---------- RAM (Linux: /proc/meminfo) ----------
RAM_PCT=""
if [ -r /proc/meminfo ]; then
  mem_total=$(awk '/^MemTotal:/ {print int($2/1024)}' /proc/meminfo)
  mem_avail=$(awk '/^MemAvailable:/ {print int($2/1024)}' /proc/meminfo)
  if [ -n "$mem_total" ] && [ -n "$mem_avail" ] && [ "$mem_total" -gt 0 ]; then
    RAM_PCT=$(( (mem_total - mem_avail) * 100 / mem_total ))
  fi
fi
if [ -n "$RAM_PCT" ]; then
  add "\"ram\": { \"usedPct\": $RAM_PCT }"
  if [ "$RAM_PCT" -ge "$CRIT_RAM_PCT" ] 2>/dev/null; then
    raise 2
  elif [ "$RAM_PCT" -ge "$WARN_RAM_PCT" ] 2>/dev/null; then
    raise 1
  fi
else
  add "\"ram\": null"
fi

# ---------- CPU / load (load1 vs nproc) ----------
LOAD1=$(awk '{print $1}' /proc/loadavg 2>/dev/null || echo "")
CPUS=$(nproc 2>/dev/null || echo 1)
add "\"load1\": ${LOAD1:-null}, \"cpus\": ${CPUS:-null}"
if [ -n "$LOAD1" ] && [ -n "$CPUS" ]; then
  WARN_LOAD=${WARN_LOAD:-$(awk "BEGIN{print $CPUS * 2}")}
  CRIT_LOAD=${CRIT_LOAD:-$(awk "BEGIN{print $CPUS * 4}")}
  over=$(awk "BEGIN{print ($LOAD1 > $CRIT_LOAD) ? 2 : (($LOAD1 > $WARN_LOAD) ? 1 : 0)}")
  raise "$over"
fi

# ---------- containers do projeto (opcional) ----------
if [ "$SKIP_DOCKER" != "1" ] && command -v docker >/dev/null 2>&1; then
  c_total=$(docker ps --filter "label=com.docker.compose.project=$PROJECT_NAME" -q 2>/dev/null | wc -l | tr -d ' ')
  c_unhealthy=$(docker ps --filter "label=com.docker.compose.project=$PROJECT_NAME" --filter "health=unhealthy" -q 2>/dev/null | wc -l | tr -d ' ')
  add "\"containers\": { \"project\": \"$(json_escape "$PROJECT_NAME")\", \"running\": $c_total, \"unhealthy\": $c_unhealthy }"
  if [ "$c_total" -lt 2 ]; then
    raise 2 # esperado: app + ingest-worker (docs/17 §6, compose E1)
  fi
  if [ "$c_unhealthy" -gt 0 ]; then
    raise 1
  fi
else
  add "\"containers\": null"
fi

# ---------- /api/health ----------
HEALTH_STATUS="unreachable"
if [ -n "$HOST" ]; then
  health_body=$(curl -fsS -m 5 "$HOST/api/health" 2>/dev/null || echo "")
  if [ -n "$health_body" ]; then
    HEALTH_STATUS=$(printf '%s' "$health_body" | node -e "let d='';process.stdin.on('data',c=>{d+=c});process.stdin.on('end',()=>{try{console.log(JSON.parse(d).status||'unparseable')}catch{console.log('unparseable')}})")
  fi
fi
add "\"health\": \"$(json_escape "$HEALTH_STATUS")\""
if [ "$HEALTH_STATUS" = "unreachable" ] || [ "$HEALTH_STATUS" = "unparseable" ]; then
  raise 2
elif [ "$HEALTH_STATUS" = "degraded" ]; then
  raise 1
fi

# ---------- uma página (HTML com conteúdo) ----------
PAGE_OK="false"
if [ -n "$HOST" ]; then
  page_code=$(curl -sS -o /dev/null -m 8 -w '%{http_code}' "$HOST/mega-sena" 2>/dev/null || echo 000)
  if [ "$page_code" = "200" ]; then
    PAGE_OK="true"
  else
    raise 2
  fi
fi
add "\"page\": { \"path\": \"/mega-sena\", \"ok\": $PAGE_OK }"

# ---------- idade da última atualização (status.json; docs/17 §2.4) ----------
# Fecho da reauditoria M-2/E6: o DATA_DIR NÃO é interpolado no código JS
# (apóstrofo na env quebraria o literal e quem controla a env local não pode
# injetar JS). O caminho entra por ARGV (process.argv[1]).
INGEST_AGE_MIN=""
INGEST_LEVEL=0
if [ -d "$DATA_DIR" ]; then
  INGEST_AGE_MIN=$(node -e "
    const fs = require('fs'), path = require('path');
    const dataDir = process.argv[1];
    let newest = null;
    try {
      for (const dir of fs.readdirSync(dataDir)) {
        const p = path.join(dataDir, dir, 'status.json');
        try {
          const s = JSON.parse(fs.readFileSync(p, 'utf8'));
          const t = s.lastSuccessAt ? Date.parse(s.lastSuccessAt) : NaN;
          if (!Number.isNaN(t) && (newest === null || t > newest)) newest = t;
        } catch {}
      }
      if (newest !== null) console.log(Math.round((Date.now() - newest) / 60000));
      else console.log('');
    } catch { console.log(''); }
  " "$DATA_DIR" 2>/dev/null || echo "")
fi
if [ -n "$INGEST_AGE_MIN" ]; then
  # relógio atrasado/fuso errado: idade negativa = tratar como recém (não mascarar alerta)
  if [ "$INGEST_AGE_MIN" -lt 0 ] 2>/dev/null; then
    INGEST_AGE_MIN=0
  fi
  if [ "$INGEST_AGE_MIN" -gt $((MAX_INGEST_AGE_MIN * 4)) ] 2>/dev/null; then
    INGEST_LEVEL=2
  elif [ "$INGEST_AGE_MIN" -gt "$MAX_INGEST_AGE_MIN" ] 2>/dev/null; then
    INGEST_LEVEL=1
  fi
  raise "$INGEST_LEVEL"
fi
add "\"ingestAgeMin\": ${INGEST_AGE_MIN:-null}"

# ---------- certificado (openssl s_client) ----------
CERT_DAYS=""
CERT_LEVEL=0
if [ -n "$HOST" ]; then
  cert_host=$(printf '%s' "$HOST" | sed 's|^https://||; s|/.*$||')
  end_date=$(openssl s_client -connect "$cert_host:443" -servername "$cert_host" </dev/null 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
  if [ -n "$end_date" ]; then
    end_epoch=$(date -d "$end_date" +%s 2>/dev/null || date -j -f '%b %d %H:%M:%S %Y %Z' "$end_date" +%s 2>/dev/null || echo "")
    if [ -n "$end_epoch" ]; then
      CERT_DAYS=$(( (end_epoch - $(date +%s)) / 86400 ))
    fi
  fi
fi
if [ -n "$CERT_DAYS" ]; then
  if [ "$CERT_DAYS" -le "$CRIT_CERT_DAYS" ] 2>/dev/null; then
    CERT_LEVEL=2
  elif [ "$CERT_DAYS" -le "$WARN_CERT_DAYS" ] 2>/dev/null; then
    CERT_LEVEL=1
  fi
  raise "$CERT_LEVEL"
else
  raise 2 # sem certificado legível em https = falha de entrega
fi
add "\"certDaysLeft\": ${CERT_DAYS:-null}"

# ---------- saída ----------
LEVEL_LABEL=ok
if [ "$LEVEL" = "1" ]; then
  LEVEL_LABEL=warn
elif [ "$LEVEL" = "2" ]; then
  LEVEL_LABEL=crit
fi
OUT="{ \"level\": \"$LEVEL_LABEL\", \"ts\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\", $BUF }"
printf '%s\n' "$OUT"

# alerta opcional (fecho da reauditoria M-2/E6):
#   - a URL NUNCA vai no argv (apareceria no `ps` do host): entra por
#     `curl -K -` (config lida da STDIN) alimentada por env;
#   - o corpo é SERIALIZADO pelo node (JSON válido mesmo com aspas/quebra de
#     linha na saída), passado por ARQUIVO (não argv);
#   - nada disso vai a log.
if [ "$LEVEL" != "0" ] && [ -n "$ALERT_WEBHOOK_URL" ] && command -v node >/dev/null 2>&1; then
  # arquivos temporários 0600 (mktemp + chmod) e limpos pelo trap do script;
  # NUNCA a variável OUT como nome de arquivo (JSON é texto, não caminho):
  PAYLOAD_FILE=$(mktemp "${TMPDIR:-/tmp}/portal-alert.XXXXXX")
  CURLCFG=$(mktemp "${TMPDIR:-/tmp}/portal-curl.XXXXXX")
  chmod 0600 "$PAYLOAD_FILE" "$CURLCFG" 2>/dev/null || true
  trap 'rm -f "$PAYLOAD_FILE" "$CURLCFG"' EXIT INT TERM
  # corpo serializado (JSON de JSON com escape correto): OUT é lido da STDIN
  # (PIPE), não como redirecionamento de arquivo; grava no PAYLOAD_FILE.
  # Sem 2>/dev/null: erro do node = aviso em stderr (payload vazio = alerta perdido).
  printf '%s' "$OUT" | node -e "
    const fs = require('fs');
    let out = '';
    process.stdin.on('data', (c) => { out += c; });
    process.stdin.on('end', () => {
      fs.writeFileSync(process.argv[1], JSON.stringify({ text: 'portal-loterias: ' + process.argv[2] + ' — ' + out.trim() }));
    });
  " "$PAYLOAD_FILE" "$LEVEL_LABEL"
  # se o payload sair VAZIO (node falhou), não faz o POST e AVISA:
  if [ -s "$PAYLOAD_FILE" ]; then
    # curl config pela stdin: url = $ALERT_WEBHOOK_URL (nunca argv);
    # a URL precisa ser escapada para a gramática de config do curl:
    printf 'url = "%s"\n' "$(printf '%s' "$ALERT_WEBHOOK_URL" | sed 's/"/\\"/g')" | curl -fsS -m 5 -K - \
      -H 'Content-Type: application/json' --data-binary "@$PAYLOAD_FILE" \
      >/dev/null 2>&1 || true
  else
    echo "monitor: AVISO — payload do webhook VAZIO (node falhou?); alerta NÃO enviado" >&2
  fi
fi

exit "$LEVEL"
