import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, type Page, test } from '@playwright/test';

/**
 * Evidências visuais do PR da Quina (docs/15 §6.2): screenshots dos 5 estados
 * obrigatórios do volante, em 360×640 e 1280×800, claro e escuro, salvos em
 * `test-results/capturas/`. Nenhum dado inventado: o concurso é o real 7164.
 */

const SAIDA = join('test-results', 'capturas');

async function abrir(page: Page, escuro: boolean) {
  await page.emulateMedia({ colorScheme: escuro ? 'dark' : 'light' });
  await page.goto('/quina/conferir');
  await expect(page.locator('[role="checkbox"]')).toHaveCount(80);
}

async function capturar(page: Page, nome: string) {
  await page.screenshot({ path: join(SAIDA, nome), fullPage: true, animations: 'disabled' });
}

async function marcar(page: Page, dezenas: number[]) {
  for (const d of dezenas)
    await page.getByRole('checkbox', { name: `Dezena ${d}`, exact: true }).click();
}

test.describe('capturas visuais da Quina (claro/escuro × 360/1280)', () => {
  test.beforeAll(() => {
    mkdirSync(SAIDA, { recursive: true });
  });

  for (const largura of [360, 1280] as const) {
    for (const escuro of [false, true] as const) {
      test(`estados do volante — ${largura}px ${escuro ? 'escuro' : 'claro'}`, async ({ page }) => {
        await page.setViewportSize({ width: largura, height: largura === 360 ? 640 : 800 });
        const sufixo = `${largura}-${escuro ? 'escuro' : 'claro'}`;
        await abrir(page, escuro);

        // 1. Vazio
        await capturar(page, `quina-vazio-${sufixo}.png`);

        // 2. Parcial (3 dezenas)
        await marcar(page, [26, 30, 50]);
        await capturar(page, `quina-parcial-${sufixo}.png`);

        // 3. Válido (jogo mínimo, 5 dezenas reais do concurso)
        await marcar(page, [62, 65]);
        await expect(page.getByText('Jogo válido. Pronto para conferir.')).toBeVisible();
        await capturar(page, `quina-valido-${sufixo}.png`);

        // 4. Limite máximo (15 dezenas)
        await marcar(
          page,
          Array.from({ length: 10 }, (_, i) => i + 1),
        );
        await expect(page.getByText('Limite de 15 dezenas atingido')).toBeVisible();
        await capturar(page, `quina-limite-${sufixo}.png`);

        // 5. Conferido com acertos destacados
        await page.getByRole('button', { name: 'Limpar' }).click();
        await marcar(page, [26, 30, 50, 62, 65]);
        await expect(page.getByRole('heading', { name: 'Resultado da conferência' })).toBeVisible();
        await capturar(page, `quina-conferido-${sufixo}.png`);
      });
    }
  }
});
