/**
 * Capturas de validação visual do ciclo (docs/15 §6.2 PASSO 1): claro/escuro
 * × 360px/desktop das rotas do ciclo, contra o servidor standalone local
 * (DATA_DIR com snapshot real). NÃO faz parte da suíte Playwright — é um
 * helper de evidência para o review do adm-design.
 *
 * Uso (com o servidor de produção rodando em 127.0.0.1:3000, sob .gate.lock):
 *   node tests/support/capturas-ciclo.mjs [baseUrl] [pastaDeSaida]
 * Saída padrão: test-results/capturas/<nome>-<viewport>-<tema>.png
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3000';
const SAIDA = process.argv[3] ?? join('test-results', 'capturas');

const ROTAS = [
  ['home', '/'],
  ['hub', '/mega-sena'],
  ['concurso', '/mega-sena/concurso/3084'],
  ['historico', '/mega-sena/historico'],
  ['conferir', '/mega-sena/conferir'],
];

const VIEWPORTS = {
  360: { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
};

mkdirSync(SAIDA, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [viewportNome, viewport] of Object.entries(VIEWPORTS)) {
    for (const tema of ['light', 'dark']) {
      const context = await browser.newContext({ viewport, colorScheme: tema });
      const page = await context.newPage();
      for (const [nome, rota] of ROTAS) {
        await page.goto(`${BASE}${rota}`, { waitUntil: 'networkidle' });
        const arquivo = join(SAIDA, `${nome}-${viewportNome}-${tema}.png`);
        await page.screenshot({ path: arquivo, fullPage: true });
        process.stdout.write(`${arquivo}\n`);
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
}
