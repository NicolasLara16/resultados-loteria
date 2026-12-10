/**
 * E1 (Fase 05): validação AUTOMATIZADA da configuração de container — lê o
 * Dockerfile e o compose de referência e afirma as propriedades de
 * segurança/operacional acordadas (docs/17 §6, D12/D22/D23/D52, docs/18
 * §2.5/§2.7, docs/21 §9). Não roda `docker build` (o adm-eng faz a revisão/
 * build multi-arch, D68): é análise de TEXTO dos arquivos, determinística.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const REPO = process.cwd();

const dockerfile = readFileSync(join(REPO, 'Dockerfile'), 'utf8');
const compose = readFileSync(join(REPO, 'deploy', 'docker-compose.reference.yml'), 'utf8');
const envExample = readFileSync(join(REPO, '.env.example'), 'utf8');

describe('Dockerfile (E1)', () => {
  it('usuário NÃO-root (USER node) e base fixada por digest', () => {
    expect(dockerfile).toMatch(/^USER node$/m);
    expect(dockerfile).toMatch(/node:.*@sha256:[0-9a-f]{64}/);
  });

  it('HEALTHCHECK presente apontando /api/health', () => {
    expect(dockerfile).toMatch(/HEALTHCHECK[\s\S]*?api\/health/);
  });

  it('identificação de release: ARG GIT_SHA/BUILD_DATE → labels OCI + ENV', () => {
    expect(dockerfile).toMatch(/ARG GIT_SHA=/);
    expect(dockerfile).toMatch(/ARG BUILD_DATE=/);
    expect(dockerfile).toMatch(/org\.opencontainers\.image\.revision=\$\{GIT_SHA\}/);
    expect(dockerfile).toMatch(/org\.opencontainers\.image\.created=\$\{BUILD_DATE\}/);
    expect(dockerfile).toMatch(/GIT_SHA=\$\{GIT_SHA\}/);
    expect(dockerfile).toMatch(/BUILD_DATE=\$\{BUILD_DATE\}/);
  });

  it('NENHUM ARG parece segredo (senha/token/chave/secret)', () => {
    const args = [...dockerfile.matchAll(/^ARG\s+([A-Z_]+)/gm)].map((m) => m[1] ?? '');
    expect(args.length).toBeGreaterThan(0);
    for (const arg of args) {
      expect(arg.toLowerCase()).not.toMatch(/password|token|secret|key|credential/);
    }
  });

  it('volume de dados e cache do ISR preparados com dono node', () => {
    expect(dockerfile).toMatch(/mkdir -p \/app\/data \/app\/\.next\/cache/);
    expect(dockerfile).toMatch(/chown -R node:node/);
    expect(dockerfile).toMatch(/DATA_DIR=\/app\/data/);
  });

  it('guarda do SITE_URL https no build (D62)', () => {
    expect(dockerfile).toMatch(/SITE_URL.*obrigat/);
  });
});

describe('deploy/docker-compose.reference.yml (E1)', () => {
  it('dois serviços (app e ingest-worker) com a MESMA imagem', () => {
    expect(compose).toMatch(/^  app:/m);
    expect(compose).toMatch(/^  ingest-worker:/m);
    const images = [...compose.matchAll(/^\s{4}image: /gm)].length;
    expect(images).toBe(2);
  });

  it('worker roda o daemon da CLI (D52/D22), sem endpoint HTTP', () => {
    expect(compose).toMatch(/command: \['node', 'dist\/cli\/scripts\/ingest\.js', 'daemon'\]/);
    expect(compose).not.toMatch(/ports:/); // NENHUMA porta publicada (M5)
  });

  it('mesmo volume DATA_DIR; .next/cache em tmpfs só no app (sem volume entre releases/réplicas)', () => {
    expect(compose.match(/app-data:\/app\/data/g)?.length).toBe(2);
    expect(compose).toMatch(/- \/app\/\.next\/cache:size=/);
    expect(compose).not.toMatch(/app-isr-cache/);
  });

  it('release vem da imagem: compose não sobrescreve GIT_SHA/BUILD_DATE', () => {
    expect(compose).not.toMatch(/^\s+GIT_SHA:/m);
    expect(compose).not.toMatch(/^\s+BUILD_DATE:/m);
  });

  it('rootfs somente leitura + tmpfs + cap_drop ALL + no-new-privileges nos 2 serviços', () => {
    expect(compose.match(/read_only: true/g)?.length).toBe(2);
    expect(compose.match(/- ALL/g)?.length).toBe(2);
    expect(compose.match(/no-new-privileges:true/g)?.length).toBe(2);
    expect(compose.match(/tmpfs:/g)?.length).toBe(2);
  });

  it('limites de recursos nos 2 serviços (docs/18 §2.7: web ≤ 2 GB, daemon 256 MB)', () => {
    expect(compose).toMatch(/cpus: '0\.5'/);
    expect(compose).toMatch(/memory: 256m/);
    expect(compose).toMatch(/memory: 1g/);
    // `limits:` em deploy.resources dos 2 serviços (8 espaços; o `ulimits:`
    // do app tem 4 e não casa):
    expect(compose.match(/^ {8}limits:/gm)?.length).toBe(2);
  });

  it('logging json-file com rotação (max-size/max-file) nos 2 serviços', () => {
    expect(compose.match(/driver: json-file/g)?.length).toBe(2);
    expect(compose.match(/max-size: '10m'/g)?.length).toBe(2);
    expect(compose.match(/max-file: '3'/g)?.length).toBe(2);
  });

  it('healthchecks: app via /api/health; worker via PROCESSO (daemon não atende HTTP)', () => {
    expect(compose).toMatch(/wget -qO- http:\/\/127\.0\.0\.1:3000\/api\/health/);
    expect(compose).toMatch(/pgrep -f "dist\/cli\/scripts\/ingest\.js daemon"/);
  });

  it('restart unless-stopped nos 2 serviços', () => {
    expect(compose.match(/restart: unless-stopped/g)?.length).toBe(2);
  });

  it('rede DEDICADA própria; NUNCA redes/volumes de n8n/PostgreSQL', () => {
    expect(compose).toMatch(/portal-internal/);
    for (const proibido of ['n8n', 'postgres', 'external']) {
      expect(compose.toLowerCase()).not.toContain(proibido);
    }
  });

  it('SEM segredos no arquivo (só referências ${VAR})', () => {
    // Nenhum valor de segredo literal: senhas/tokens/chaves com valor atribuído
    expect(compose).not.toMatch(/(PASSWORD|TOKEN|SECRET|API_KEY)\s*[:=]\s*['"]?[^\s'"$]/i);
  });
});

/**
 * Fase 05: compose de BUILD para o Coolify (build pack "Docker Compose").
 * Doc oficial: https://coolify.io/docs/applications/builds/docker-compose
 * Afirma as propriedades do reference.yml + as exigidas pelo Coolify
 * (build só no app, mesma image nos 2 serviços, depends_on, sem ports).
 */
describe('deploy/docker-compose.coolify.yml (Fase 05)', () => {
  const rawCoolifyCompose = readFileSync(
    join(REPO, 'deploy', 'docker-compose.coolify.yml'),
    'utf8',
  );
  // Só o YAML (linhas sem comentário): os comentários documentam as regras e
  // podem citar literalmente o que é proibido (ex.: "NUNCA external: true").
  const coolifyCompose = rawCoolifyCompose
    .split('\n')
    .filter((l) => !l.trimStart().startsWith('#'))
    .join('\n');

  it('dois serviços (app e ingest-worker) com a MESMA image nomeada', () => {
    expect(coolifyCompose).toMatch(/^  app:/m);
    expect(coolifyCompose).toMatch(/^  ingest-worker:/m);
    const images =
      coolifyCompose.match(/image: 'portal-loterias:\$\{GIT_SHA:-local\}'/g)?.length ?? 0;
    expect(images).toBe(2);
  });

  it('build SOMENTE no app, com context ., dockerfile Dockerfile e args de release', () => {
    expect(coolifyCompose.match(/^    build:$/gm)?.length).toBe(1);
    expect(coolifyCompose).toMatch(/context: \.$/m);
    expect(coolifyCompose).toMatch(/dockerfile: Dockerfile$/m);
    expect(coolifyCompose).toMatch(/SITE_URL: '\$\{SITE_URL:\?/m);
    expect(coolifyCompose).toMatch(/GIT_SHA: '\$\{GIT_SHA:-unknown\}'/m);
    expect(coolifyCompose).toMatch(/BUILD_DATE: '\$\{BUILD_DATE:-unknown\}'/m);
  });

  it('worker depende do app (ordem de build da imagem única), sem condition', () => {
    expect(coolifyCompose.match(/depends_on:/g)?.length).toBe(1);
    expect(coolifyCompose).toMatch(/depends_on:\n {6}- app\n/);
    expect(coolifyCompose).not.toMatch(/service_healthy/);
  });

  it('NENHUMA porta publicada (M5; Coolify roteia pela aba Domains)', () => {
    expect(coolifyCompose).not.toMatch(/^\s+ports:/m);
    expect(coolifyCompose).not.toMatch(/published:/);
  });

  it('rootfs somente leitura + tmpfs + cap_drop ALL + no-new-privileges nos 2 serviços', () => {
    expect(coolifyCompose.match(/read_only: true/g)?.length).toBe(2);
    expect(coolifyCompose.match(/- ALL/g)?.length).toBe(2);
    expect(coolifyCompose.match(/no-new-privileges:true/g)?.length).toBe(2);
    expect(coolifyCompose.match(/tmpfs:/g)?.length).toBe(2);
  });

  it('limites: app 1.0/1g e worker 0.5/256m', () => {
    expect(coolifyCompose).toMatch(/cpus: '1\.0'/);
    expect(coolifyCompose).toMatch(/memory: 1g/);
    expect(coolifyCompose).toMatch(/cpus: '0\.5'/);
    expect(coolifyCompose).toMatch(/memory: 256m/);
  });

  it('MESMO volume nomeado app-data em /app/data nos 2 serviços; sem external', () => {
    expect(coolifyCompose.match(/app-data:\/app\/data/g)?.length).toBe(2);
    expect(coolifyCompose).toMatch(/^  app-data: \{\}$/m);
    expect(coolifyCompose).not.toMatch(/external/);
  });

  it('rede dedicada portal-internal; NUNCA redes/volumes de n8n/PostgreSQL', () => {
    expect(coolifyCompose).toMatch(/portal-internal/);
    const lower = coolifyCompose.toLowerCase();
    for (const proibido of ['n8n', 'postgres', 'external']) {
      expect(lower, proibido).not.toContain(proibido);
    }
  });

  it('SITE_URL obrigatória (${SITE_URL:?}) no ambiente do app (D62)', () => {
    const envBlock = coolifyCompose.slice(
      coolifyCompose.indexOf('environment:'),
      coolifyCompose.indexOf('volumes:'),
    );
    expect(envBlock).toMatch(/SITE_URL: '\$\{SITE_URL:\?/);
    expect(envBlock).toMatch(/SITE_ENV: '\$\{SITE_ENV:-\}'/);
    expect(envBlock).toMatch(/TRUST_PROXY: '\$\{TRUST_PROXY:-0\}'/);
  });

  it('NÃO força TZ/DATA_DIR/RATE_LIMIT_* (defaults da imagem do Dockerfile)', () => {
    expect(coolifyCompose).not.toMatch(/^\s+TZ:/m);
    expect(coolifyCompose).not.toMatch(/^\s+DATA_DIR:/m);
    expect(coolifyCompose).not.toMatch(/^\s+RATE_LIMIT_/m);
  });

  it('SEM ADS_DEBUG_*, BACKUP_* nem NEXT_PUBLIC_ADSENSE_CLIENT (D66/D25)', () => {
    expect(coolifyCompose).not.toMatch(/ADS_DEBUG_|BACKUP_|NEXT_PUBLIC_ADSENSE_CLIENT/);
  });

  it('healthchecks: app via /api/health; worker via PROCESSO (daemon não atende HTTP)', () => {
    expect(coolifyCompose).toMatch(/wget -qO- http:\/\/127\.0\.0\.1:3000\/api\/health/);
    expect(coolifyCompose).toMatch(/pgrep -f "dist\/cli\/scripts\/ingest\.js daemon"/);
  });

  it('restart unless-stopped nos 2 serviços; logging rotativo nos 2', () => {
    expect(coolifyCompose.match(/restart: unless-stopped/g)?.length).toBe(2);
    expect(coolifyCompose.match(/driver: json-file/g)?.length).toBe(2);
    expect(coolifyCompose.match(/max-size: '10m'/g)?.length).toBe(2);
    expect(coolifyCompose.match(/max-file: '3'/g)?.length).toBe(2);
  });

  it('SEM segredos no arquivo (só referências ${VAR})', () => {
    expect(coolifyCompose).not.toMatch(/(PASSWORD|TOKEN|SECRET|API_KEY)\s*[:=]\s*['"]?[^\s'"$]/i);
  });
});

describe('.env.example (E1) — chaves conferidas por grep em process.env', () => {
  const requiredKeys = [
    'SITE_URL',
    'DATA_DIR',
    'TZ',
    'TRUST_PROXY',
    'RATE_LIMIT_API_PER_MINUTE',
    'RATE_LIMIT_CONFERIR_PER_MINUTE',
    'SITE_ENV',
    'ADS_DEBUG_LAYOUT',
    'ADS_DEBUG_E2E_BUILD',
    'BACKUP_TARGET',
    'BACKUP_ENCRYPTION_KEY',
    'GIT_SHA',
    'BUILD_DATE',
  ];

  it('contém TODAS as chaves lidas pelo código/app', () => {
    for (const key of requiredKeys) {
      expect(envExample, key).toMatch(new RegExp(`^${key}=`, 'm'));
    }
  });

  it('NÃO contém NEXT_PUBLIC_ADSENSE_CLIENT (D66: o dono proibiu AdSense nesta fase)', () => {
    expect(envExample).not.toMatch(/^NEXT_PUBLIC_ADSENSE_CLIENT=/m);
  });

  it('documenta que SITE_ENV vazio = produção e NUNCA deve ficar em staging no go-live', () => {
    expect(envExample).toMatch(/NUNCA deixar em staging no go-live/);
  });

  it('SEM valores de segredo (tudo vazio após o =)', () => {
    for (const line of envExample.split('\n')) {
      const m = /^([A-Z_]+)=(.*)$/.exec(line);
      if (!m) continue;
      expect(m[2]?.trim(), m[1]).toBe('');
    }
  });

  it('documenta que ADS_DEBUG_* são SÓ de teste E2E (M-1/D66)', () => {
    expect(envExample).toMatch(/SÓ infraestrutura de teste E2E/);
  });
});

describe('.dockerignore (E1)', () => {
  it('exclui o que o build não precisa (dados, e2e, docs, segredos)', () => {
    const content = readFileSync(join(REPO, '.dockerignore'), 'utf8');
    for (const item of [
      'node_modules',
      '.next',
      'data',
      '.git',
      'tests',
      'docs',
      'deploy',
      'evidencias',
      '.env',
    ]) {
      expect(content, item).toMatch(new RegExp(`^${item.replace('.', '\\.')}$`, 'm'));
    }
    // tests/support volta: src/**/__tests__ importam e o next build faz typecheck
    expect(content).toMatch(/^!tests\/support$/m);
    // .env.example entra (documentação de chaves), .env NUNCA:
    expect(content).toMatch(/^!\.env\.example$/m);
  });
});
