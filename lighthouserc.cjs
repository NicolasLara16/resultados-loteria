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

/**
 * Etapa L: as 5 rotas editoriais (EDITORIAL_NOVAS em
 * src/components/lottery/editorial-registry.ts — mesma lista; o registry TS
 * não é compilado para dist/cli) e as institucionais também são medidas.
 */
const EDITORIAIS = [
  'como-jogar',
  'como-conferir',
  'regras-e-premiacao',
  'calendario-de-sorteios',
  'perguntas-frequentes',
];
const INSTITUCIONAIS = ['/sobre', '/contato', '/termos-de-uso', '/politica-de-privacidade'];

/** Perfil: `PORTAL_LH_PERFIL=mobile` (emulação móvel + throttling) ou desktop (padrão). */
const MOBILE = process.env.PORTAL_LH_PERFIL === 'mobile';

const urls = [`${BASE}/`, `${BASE}/conferir`, ...INSTITUCIONAIS.map((p) => `${BASE}${p}`)];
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
    ...EDITORIAIS.map((p) => `${BASE}/${mod.slug}/${p}`),
  );
}

// O servidor herda o ambiente deste processo (o LHCI o inicia como filho).
process.env.DATA_DIR = SNAPSHOT_DIR;
process.env.HOSTNAME = '127.0.0.1';
process.env.SITE_URL = process.env.SITE_URL || BASE;
// M-2: o LHCI dispara várias medições por URL do mesmo IP; teto alto SÓ aqui
// (o default de produção do limitador, 60 req/min, não muda).
process.env.RATE_LIMIT_API_PER_MINUTE = process.env.RATE_LIMIT_API_PER_MINUTE || '100000';
process.env.RATE_LIMIT_CONFERIR_PER_MINUTE = process.env.RATE_LIMIT_CONFERIR_PER_MINUTE || '100000';

module.exports = {
  ci: {
    collect: {
      startServerCommand:
        'node tests/e2e/copy-standalone-static.mjs && node .next/standalone/server.js',
      startServerReadyPattern: 'Ready in|started server|Local:',
      startServerReadyTimeout: 120000,
      url: urls,
      numberOfRuns: 3,
      // Mobile = padrão do Lighthouse (sem preset): Moto G Power + throttling simulado.
      settings: MOBILE ? {} : { preset: 'desktop' },
    },
    assert: {
      aggregationMethod: 'median',
      assertions: {
        // docs/18 §4 linha 15: perf >= 0,95 desktop e >= 0,90 mobile; CLS <= 0,05.
        'categories:performance': ['error', { minScore: MOBILE ? 0.9 : 0.95 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.05 }],
        'categories:accessibility': ['error', { minScore: 1 }],
        'categories:best-practices': ['error', { minScore: 0.9 }],
        'categories:seo': ['error', { minScore: 1 }],
      },
    },
    upload: {
      target: 'filesystem',
      outputDir: MOBILE ? '.lighthouseci/mobile' : '.lighthouseci/desktop',
    },
  },
};
