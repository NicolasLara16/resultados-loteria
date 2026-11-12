import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * A11y (docs/05 C0: axe sem violações) nas páginas-chave do C0.
 * Roda no projeto desktop-chrome; regras WCAG 2.x A/AA (tags wcag2a, wcag2aa).
 */

async function scan(page: import('@playwright/test').Page, path: string) {
  await page.goto(path);
  // Aguarda a hidratação concluir (announcer só existe depois do app router
  // assumir): sem isso, no 404 o DOM ainda é o shell #__next_error__ do Next
  // (sem lang="pt-BR") e o axe acusa html-has-lang falsamente.
  await page
    .waitForFunction(() => !!document.querySelector('next-route-announcer'), undefined, {
      timeout: 30_000,
    })
    .catch(() => {
      // Se a hidratação não concluir, seguimos e o axe mostra o estado real.
    });
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const violacoes = results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(violacoes, `Violações axe em ${path}`).toEqual([]);
}

const ROTAS_AXE = [
  '/',
  '/conferir',
  '/mega-sena',
  '/mega-sena/concurso/3084',
  '/mega-sena/historico',
  '/mega-sena/conferir',
  '/rota-inexistente-404',
];

test.describe('axe sem violações (C0/Fase B/C)', () => {
  for (const rota of ROTAS_AXE) {
    test(`sem violações em ${rota}`, async ({ page }) => {
      await scan(page, rota);
    });
  }
});
