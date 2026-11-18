/* eslint-disable @typescript-eslint/no-require-imports -- config CommonJS do LHCI (require obrigatório) */
/**
 * Lighthouse CI (docs/18 §2.6/§3.2, etapa A; corrige S4: nada de URL fixa).
 *
 * As URLs são GERADAS de `listEnabled()` (registry compilado pela CLI em
 * `dist/cli/`, então rode `npm run build:cli` antes) e do snapshot REAL de
 * E2E em `.data-e2e/<id>/meta.json` (`lastContest`), o mesmo que o Playwright
 * usa (gerado pelo `npm test`, tests/unit/e2e-snapshot.test.ts). Uma
 * modalidade habilitada no futuro entra sozinha (docs/18 §7, ressalva 2).
 *
 * Servidor: o standalone (`next start` não serve `output: 'standalone'`),
 * com DATA_DIR absoluto em `.data-e2e` e SITE_URL de loopback (D62).
 *
 * Asserções (docs/18 §8.4 X3): a11y = 1 e SEO = 1; performance >= 0,95
 * (desktop). Agregação pela MEDIANA de 3 execuções (ruído de ambiente).
 */
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

const ROOT = __dirname;
const REGISTRY = join(ROOT, 'dist', 'cli', 'src', 'lotteries', 'core', 'registry.js');
const SNAPSHOT_DIR = join(ROOT, '.data-e2e');
const BASE = 'http://127.0.0.1:3000';

if (!existsSync(REGISTRY)) {
  throw new Error('lighthouserc: rode `npm run build:cli` antes (registry compilado ausente).');
}
const { listEnabled } = require(REGISTRY);

const urls = [`${BASE}/`, `${BASE}/conferir`];
for (const mod of listEnabled()) {
  const metaPath = join(SNAPSHOT_DIR, mod.id, 'meta.json');
  if (!existsSync(metaPath)) {
    throw new Error(
      `lighthouserc: snapshot E2E ausente para ${mod.id} (${metaPath}); rode \`npm test\` antes.`,
    );
  }
  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  urls.push(
    `${BASE}/${mod.slug}`,
    `${BASE}/${mod.slug}/concurso/${meta.lastContest}`,
    `${BASE}/${mod.slug}/historico`,
    `${BASE}/${mod.slug}/conferir`,
  );
}

// O servidor herda o ambiente deste processo (o LHCI o inicia como filho).
process.env.DATA_DIR = SNAPSHOT_DIR;
process.env.HOSTNAME = '127.0.0.1';
process.env.SITE_URL = process.env.SITE_URL || BASE;

module.exports = {
  ci: {
    collect: {
      startServerCommand:
        'node tests/e2e/copy-standalone-static.mjs && node .next/standalone/server.js',
      startServerReadyPattern: 'Ready in|started server|Local:',
      startServerReadyTimeout: 120000,
      url: urls,
      numberOfRuns: 3,
      settings: { preset: 'desktop' },
    },
    assert: {
      aggregationMethod: 'median',
      assertions: {
        'categories:performance': ['error', { minScore: 0.95 }],
        'categories:accessibility': ['error', { minScore: 1 }],
        'categories:best-practices': ['error', { minScore: 0.9 }],
        'categories:seo': ['error', { minScore: 1 }],
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci' },
  },
};
