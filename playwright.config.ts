import { defineConfig, devices } from '@playwright/test';
import { join } from 'node:path';

// D62 (docs/18 §1.1): o servidor de produção recusa subir sem SITE_URL; nos
// testes locais vale a origem de loopback. Definida aqui (processo do runner)
// para que webServer e servidores auxiliares (capturas) a herdem.
process.env.SITE_URL ??= 'http://127.0.0.1:3000';
// M-2 (rate limit em src/proxy.ts): a suíte inteira sai de 127.0.0.1 e
// dividiria UM balde de 60 req/min em /api e /conferir. Teto alto SÓ no
// ambiente de teste; o default de produção (60/min) não muda.
process.env.RATE_LIMIT_API_PER_MINUTE ??= '100000';
process.env.RATE_LIMIT_CONFERIR_PER_MINUTE ??= '100000';

/**
 * E2E (spike de isolamento D21, teste sentinela A2, a11y, Fases B/C). Roda
 * contra o build de produção (`next start`), nunca contra dados fictícios.
 *
 * Dados (decisão B1): o globalSetup (tests/e2e/global-setup.ts) gera um
 * snapshot REAL em .data-e2e/ via buildE2eSnapshot() — mesmo store de
 * produção, fixtures oficiais 3080–3084 (docs/09 §8) — e o webServer sobe com
 * DATA_DIR ABSOLUTO apontando para .data-e2e, exercitando a MESMA leitura
 * verificada (sha256+schema+consistência) da produção. IMPORTANTE: o
 * `next build` do E2E também roda com DATA_DIR apontando para .data-e2e
 * (snapshot gerado antes), para que o prerender do ISR contenha os mesmos
 * dados reais do runtime — caches de ISR são persistentes entre execuções.
 * Estados ok/stale dependem do relógio; os specs aceitam ambos.
 */
export default defineConfig({
  globalSetup: 'tests/e2e/global-setup.ts',
  testDir: 'tests/e2e',
  fullyParallel: true,
  // Spike C0: servidor Next único (node .next/standalone/server.js) atende os
  // dois projetos; mais workers em paralelo causou ERR_ABORTED/timeout sob
  // carga (flaky), sem relação com as afirmações dos testes.
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'list' : 'html',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'] } },
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    // `output: standalone` (imagem Docker, docs/06 §2): o servidor standalone é
    // a mesma forma de produção; `next start` não é suportado com standalone.
    // O helper repõe os assets estáticos que o build não copia (e que cada
    // rebuild apaga) — sem eles a página 404 cai no #__next_error__ padrão.
    command: 'node tests/e2e/copy-standalone-static.mjs && node .next/standalone/server.js',
    url: 'http://127.0.0.1:3000/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      HOSTNAME: '127.0.0.1',
      SITE_URL: process.env.SITE_URL,
      RATE_LIMIT_API_PER_MINUTE: process.env.RATE_LIMIT_API_PER_MINUTE,
      RATE_LIMIT_CONFERIR_PER_MINUTE: process.env.RATE_LIMIT_CONFERIR_PER_MINUTE,
      // 5A: modo debugLayoutPreview (restrito a teste) repassado ao servidor —
      // em produção a env não existe; undefined aqui = comportamento D66.
      // M-1 (docs/13): o preview agora exige TAMBÉM ADS_DEBUG_E2E_BUILD=1
      // (segunda chave, só de infra de teste — o deploy nunca a define). O
      // runner deriva do ADS_DEBUG_LAYOUT do momento B e o operador pode
      // sobrescrever.
      ADS_DEBUG_LAYOUT: process.env.ADS_DEBUG_LAYOUT ?? '',
      ADS_DEBUG_E2E_BUILD:
        process.env.ADS_DEBUG_E2E_BUILD ?? (process.env.ADS_DEBUG_LAYOUT === '1' ? '1' : ''),
      // Caminho ABSOLUTO: o standalone não troca de cwd, mas evita qualquer
      // ambiguidade de resolução relativa entre build e runtime (B1).
      DATA_DIR: join(process.cwd(), '.data-e2e'),
    },
  },
});
