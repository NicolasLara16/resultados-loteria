import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, type Page, test } from '@playwright/test';

/**
 * Evidências visuais do PR da Quina e do PR da Lotofácil (docs/15 §6.2/§8):
 * screenshots dos 5 estados obrigatórios do volante, em 360×640 e 1280×800,
 * claro e escuro, salvos em `test-results/capturas/`. Nenhum dado inventado:
 * os concursos são os reais 7164 (Quina) e 3826 (Lotofácil).
 *
 * Parecer adm-design (BAIXA): a conferência é REATIVA (o resultado aparece
 * assim que o jogo fica válido), então o estado "válido" era idêntico ao
 * "conferido". Os dois agora são estados DISTINTOS de verdade:
 * - "válido": jogo válido SEM prêmio → "Não foi premiado neste concurso"
 *   (sem cotas, sem estimativa);
 * - "conferido": jogo PREMIADO com as dezenas do concurso real → cotas por
 *   faixa, dezenas acertadas destacadas e "Estimativa total".
 */

const SAIDA = join('test-results', 'capturas');

async function abrir(page: Page, escuro: boolean, rota: string, checkboxes: number) {
  await page.emulateMedia({ colorScheme: escuro ? 'dark' : 'light' });
  await page.goto(rota);
  await expect(page.locator('[role="checkbox"]')).toHaveCount(checkboxes);
}

async function capturar(page: Page, nome: string) {
  await page.screenshot({ path: join(SAIDA, nome), fullPage: true, animations: 'disabled' });
}

async function marcar(page: Page, dezenas: number[]) {
  for (const d of dezenas)
    await page.getByRole('checkbox', { name: `Dezena ${d}`, exact: true }).click();
}

interface EstadosVolante {
  slug: string;
  /** Dezenas do concurso real (estado "conferido" PREMIADO). */
  concurso: number[];
  /** Jogo válido SEM prêmio (estado "válido" distinto do conferido). */
  valido: number[];
  /** Dezenas para o estado parcial (abaixo do mínimo). */
  parciais: number[];
  /** Mensagem determinística do estado parcial (validação do motor). */
  mensagemParcial: string;
  /** Cota premiada determinística do estado conferido (distinção do estado 3). */
  cotaConferida: string;
  limite: number;
}

const MODALIDADES: readonly EstadosVolante[] = [
  {
    slug: 'quina',
    // 7164 = 26,30,50,62,65. Jogo válido sem prêmio: 5 dezenas de fora
    // (0 acertos < Duque). Conferido: as sorteadas (cotas + estimativa).
    concurso: [26, 30, 50, 62, 65],
    valido: [7, 13, 21, 34, 48],
    parciais: [26, 30, 50],
    mensagemParcial: 'A aposta tem 3 dezenas; marque pelo menos 5.',
    cotaConferida: 'Quina (5 acertos): 1 cota',
    limite: 15,
  },
  {
    slug: 'lotofacil',
    // 3826 sorteia 15 das 25: nenhuma aposta válida tem 0 acertos; o estado
    // "válido" usa 10 de fora + 5 sorteadas = 5 acertos (< 11, sem prêmio).
    concurso: [1, 2, 3, 5, 8, 9, 12, 13, 15, 18, 19, 21, 22, 24, 25],
    valido: [4, 6, 7, 10, 11, 14, 16, 17, 20, 23, 1, 2, 3, 5, 8],
    parciais: [1, 2, 3, 5, 8, 9, 12, 13, 15, 18],
    mensagemParcial: 'A aposta tem 10 dezenas; marque pelo menos 15.',
    cotaConferida: '15 acertos: 1 cota',
    limite: 20,
  },
];

test.describe('capturas visuais do volante (claro/escuro × 360/1280)', () => {
  test.beforeAll(() => {
    mkdirSync(SAIDA, { recursive: true });
  });

  for (const mod of MODALIDADES) {
    for (const largura of [360, 1280] as const) {
      for (const escuro of [false, true] as const) {
        test(`estados do volante da ${mod.slug} — ${largura}px ${escuro ? 'escuro' : 'claro'}`, async ({
          page,
        }) => {
          await page.setViewportSize({ width: largura, height: largura === 360 ? 640 : 800 });
          const sufixo = `${largura}-${escuro ? 'escuro' : 'claro'}`;
          await abrir(page, escuro, `/${mod.slug}/conferir`, mod.slug === 'quina' ? 80 : 25);

          // 1. Vazio
          await capturar(page, `${mod.slug}-vazio-${sufixo}.png`);

          // 2. Parcial
          await marcar(page, mod.parciais);
          await expect(page.getByText(mod.mensagemParcial)).toBeVisible();
          await capturar(page, `${mod.slug}-parcial-${sufixo}.png`);

          // 3. Válido: jogo válido SEM prêmio (valor da aposta + aviso legal,
          //    mas sem cotas — o resultado reativo mostra "Não foi premiado").
          await page.getByRole('button', { name: 'Limpar' }).click();
          await marcar(page, mod.valido);
          await expect(page.getByText('Jogo válido. Pronto para conferir.')).toBeVisible();
          await expect(page.getByText(/Não foi premiado neste concurso/)).toBeVisible();
          await capturar(page, `${mod.slug}-valido-${sufixo}.png`);

          // 4. Limite máximo
          await page.getByRole('button', { name: 'Limpar' }).click();
          await marcar(
            page,
            Array.from({ length: mod.limite }, (_, i) => i + 1),
          );
          await expect(page.getByText(`Limite de ${mod.limite} dezenas atingido`)).toBeVisible();
          await capturar(page, `${mod.slug}-limite-${sufixo}.png`);

          // 5. Conferido PREMIADO (distinto do estado 3): cotas por faixa +
          //    dezenas acertadas destacadas + Estimativa total.
          await page.getByRole('button', { name: 'Limpar' }).click();
          await marcar(page, mod.concurso);
          await expect(
            page.getByRole('heading', { name: 'Resultado da conferência' }),
          ).toBeVisible();
          await expect(page.getByText(mod.cotaConferida)).toBeVisible();
          await capturar(page, `${mod.slug}-conferido-${sufixo}.png`);
        });
      }
    }
  }
});
