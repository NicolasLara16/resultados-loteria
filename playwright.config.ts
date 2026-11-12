import { defineConfig, devices } from '@playwright/test';

/**
 * E2E (spike de isolamento D21, teste sentinela A2, a11y): specs chegam na etapa 2.
 * Roda contra o build de produção (`next start`), nunca contra dados fictícios.
 */
export default defineConfig({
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
    env: { HOSTNAME: '127.0.0.1' },
  },
});
