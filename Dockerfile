# syntax=docker/dockerfile:1
# Portal de Loterias — imagem de produção (docs/06 §2, docs/08 M5/B6).
# Base fixada por VERSÃO e DIGEST (índice multi-arch: amd64 + arm64/Ampere).
# node:22.23.5-alpine3.24, digest verificado no registry em 2026-11-12.
ARG NODE_IMAGE=node:22.23.5-alpine3.24@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a

# ---------- deps: só dependências, cacheável ----------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# --ignore-scripts: nenhum pacote do lockfile precisa de script de instalação
# no Linux (B6; ver relatório). Se algum passar a precisar, revisar antes.
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit

# ---------- build ----------
FROM ${NODE_IMAGE} AS build
WORKDIR /app
# D62 (docs/18 §1.1): URL pública canônica OBRIGATÓRIA e https — canonical,
# sitemap, robots e OG das páginas estáticas são gerados no build com ela.
ARG SITE_URL
RUN case "$SITE_URL" in https://*) ;; *) echo "SITE_URL (build-arg) obrigatória e https://" >&2; exit 1;; esac
ENV NEXT_TELEMETRY_DISABLED=1 \
    SITE_URL=${SITE_URL}
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build
# CLI de ingestão (docs/09 §4.1, D26): scripts/ingest.ts → dist/cli (CommonJS).
# Guarda (docs/17 C1/C2): o JS COMPILADO precisa carregar. Sem argumentos a CLI
# responde "uso inválido" (exit 64); qualquer outro código (ex.: SyntaxError de
# top-level await em CJS) aborta o build da imagem.
RUN npm run build:cli \
 && { node dist/cli/scripts/ingest.js >/dev/null 2>&1; test $? -eq 64; }

# ---------- runner: mínimo, não-root ----------
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
# D62: a mesma origem do build (o servidor recusa subir sem ela; instrumentation.ts).
ARG SITE_URL
# E1 (Fase 05): identificação de release — build-args pelo CI/adm-eng:
#   docker build --build-arg GIT_SHA=$(git rev-parse HEAD) \
#                --build-arg BUILD_DATE=$(date -u +%Y-%m-%dT%H:%M:%SZ) ...
# Vão para labels OCI e ENV (o /api/health expõe "release"; não é sensível:
# hash público do commit e data UTC do build). O dono/monitor correlaciona
# release × resultado (docs/24).
ARG GIT_SHA=unknown
ARG BUILD_DATE=unknown
LABEL org.opencontainers.image.title="portal-loterias" \
      org.opencontainers.image.revision=${GIT_SHA} \
      org.opencontainers.image.created=${BUILD_DATE}
ENV SITE_URL=${SITE_URL} \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/app/data \
    TZ=America/Sao_Paulo \
    GIT_SHA=${GIT_SHA} \
    BUILD_DATE=${BUILD_DATE}

# Diretórios graváveis (D12/D23): dados (volume) e cache do ISR. O resto é
# somente leitura em produção (read-only rootfs no Coolify/Docker).
RUN mkdir -p /app/data /app/.next/cache \
 && chown -R node:node /app/data /app/.next \
 && chmod 0750 /app/data

COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# CLI de ingestão (D22/D26/D52): a MESMA imagem roda o 2º serviço `ingest-worker`
# (command override `node dist/cli/scripts/ingest.js daemon`, mesmo volume
# DATA_DIR, sem porta) ou, na alternativa, `... tick --all` via Scheduled Task
# (docs/17 §2.1). Sem endpoint HTTP de ingestão/revalidação. O zod vai
# explícito porque o standalone só traça o que o servidor Next importa.
COPY --from=build --chown=node:node /app/dist/cli ./dist/cli
COPY --from=build --chown=node:node /app/node_modules/zod ./node_modules/zod

USER node
# Porta interna do container; NÃO publicar no host (só a rede do proxy, M5).
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1

CMD ["node", "server.js"]
