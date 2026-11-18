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
  /** Nº de células do volante (100 na Lotomania). */
  celulas: number;
  /** Mensagem do estado 4 (Limite): no pick FIXO (Lotomania 50/50) o motor
   *  diz "Jogo válido. Pronto para conferir." — o estado é distinto pelas
   *  50 dezenas marcadas e pelas 50 restantes em aria-disabled. */
  mensagemLimite: string;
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
    celulas: 80,
    mensagemLimite: 'Limite de 15 dezenas atingido',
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
    celulas: 25,
    mensagemLimite: 'Limite de 20 dezenas atingido',
  },
  {
    slug: 'lotomania',
    // 2997 sorteia 20 das 100 dezenas. Conferido PREMIADO: 17 sorteadas +
    // 33 de fora → EXATAMENTE 17 acertos (faixa 4, R$ 268,68). Estado
    // "válido" sem prêmio: 14 sorteadas + 36 de fora → 14 acertos (buraco).
    concurso: [
      3, 9, 10, 11, 13, 17, 21, 30, 34, 35, 39, 45, 70, 73, 76, 78, 79, 1, 2, 4, 5, 6, 7, 8, 12, 14,
      15, 16, 18, 19, 20, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 36, 37, 38, 40, 41, 42, 43,
      44,
    ],
    valido: [
      3, 9, 10, 11, 13, 17, 21, 30, 34, 35, 39, 45, 70, 73, 1, 2, 4, 5, 6, 7, 8, 12, 14, 15, 16, 18,
      19, 20, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 36, 37, 38, 40, 41, 42, 43, 44, 46, 47,
      48,
    ],
    parciais: [3, 9, 10, 11, 13, 17, 21, 30, 34, 35],
    // pick 50–50: a mensagem canônica do motor é "marque exatamente 50".
    mensagemParcial: 'A aposta tem 10 dezenas; marque exatamente 50.',
    cotaConferida: '17 acertos: 1 cota',
    limite: 50,
    celulas: 100,
    mensagemLimite: 'Jogo válido. Pronto para conferir.',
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
          // Lotomania marca 50 dezenas várias vezes: folga além dos 30s padrão.
          test.setTimeout(120_000);
          await page.setViewportSize({ width: largura, height: largura === 360 ? 640 : 800 });
          const sufixo = `${largura}-${escuro ? 'escuro' : 'claro'}`;
          await abrir(page, escuro, `/${mod.slug}/conferir`, mod.celulas);

          // 1. Vazio
          await capturar(page, `${mod.slug}-vazio-${sufixo}.png`);

          // 2. Parcial
          await marcar(page, mod.parciais);
          await expect(page.getByText(mod.mensagemParcial)).toBeVisible();
          await capturar(page, `${mod.slug}-parcial-${sufixo}.png`);

          // 3. Válido: jogo válido SEM prêmio (valor da aposta + aviso legal,
          //    mas sem cotas — o resultado reativo mostra "Não foi premiado").
          // MV2-03: Limpar no grupo "Ações do volante" (o sticky bar tem o seu).
          await page
            .getByRole('group', { name: 'Ações do volante' })
            .getByRole('button', { name: 'Limpar' })
            .click();
          await marcar(page, mod.valido);
          await expect(page.getByText('Jogo válido. Pronto para conferir.')).toBeVisible();
          await expect(page.getByText(/Não foi premiado neste concurso/)).toBeVisible();
          await capturar(page, `${mod.slug}-valido-${sufixo}.png`);

          // 4. Limite máximo
          await page
            .getByRole('group', { name: 'Ações do volante' })
            .getByRole('button', { name: 'Limpar' })
            .click();
          await marcar(
            page,
            Array.from({ length: mod.limite }, (_, i) => i + 1),
          );
          await expect(page.getByText(mod.mensagemLimite).first()).toBeVisible();
          await capturar(page, `${mod.slug}-limite-${sufixo}.png`);

          // 5. Conferido PREMIADO (distinto do estado 3): cotas por faixa +
          //    dezenas acertadas destacadas + Estimativa total.
          await page
            .getByRole('group', { name: 'Ações do volante' })
            .getByRole('button', { name: 'Limpar' })
            .click();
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

test.describe('capturas do UpdateStatus (docs/19 §1.3; claro/escuro × 360/1280)', () => {
  test.beforeAll(() => {
    mkdirSync(SAIDA, { recursive: true });
  });

  for (const slug of ['mega-sena', 'lotomania']) {
    for (const largura of [360, 1280] as const) {
      for (const escuro of [false, true] as const) {
        test(`update-status do hub da ${slug} — ${largura}px ${escuro ? 'escuro' : 'claro'}`, async ({
          page,
        }) => {
          await page.setViewportSize({ width: largura, height: largura === 360 ? 640 : 800 });
          await page.emulateMedia({ colorScheme: escuro ? 'dark' : 'light' });
          await page.goto(`/${slug}`);
          const alvo = page.locator('p[role="status"]', { hasText: 'Atualizado em' }).first();
          await expect(alvo).toBeVisible();
          await expect(alvo).toContainText('Atualizado em');
          await page.screenshot({
            path: join(
              SAIDA,
              `update-status-${slug}-${largura}-${escuro ? 'escuro' : 'claro'}.png`,
            ),
            fullPage: true,
            animations: 'disabled',
          });
        });
      }
    }
  }
});

/**
 * Estados do selo para CAPTURA (parecer adm-design BAIXA-3), todos com
 * status.json de FIXTURE gerado pelo helper (proveniência real):
 * - "Em dia": concurso 3084 da Mega (status ok, carimbo real);
 * - "Fonte indisponível": conferidor da Quina (status failing do helper);
 * - "Sem dados ainda": servidor AUXILIAR com volume SÓ de status (sem
 *   snapshot = `unavailable` REAL, docs/17 §3.3) — mesmo build standalone em
 *   outra porta, encerrado no afterAll (NUNCA servidor vivo).
 * - Home compacta: selo por card, 360/1280 claro/escuro.
 */
const PORTA_AUX = 3101;
let servidorAux: import('node:child_process').ChildProcess | null = null;

test.describe('capturas dos 4 estados do UpdateStatus (BAIXA-3)', () => {
  test.beforeAll(async () => {
    mkdirSync(SAIDA, { recursive: true });
    const { buildE2eStatusOnlySnapshot } = await import('../support/build-e2e-snapshot');
    // Dentro de .data-e2e/ (gitignored): volume SÓ de status, sem tocar o
    // volume principal usado pelos demais specs.
    await buildE2eStatusOnlySnapshot(join('.data-e2e', 'status-only'));
    const { spawn } = await import('node:child_process');
    servidorAux = spawn(process.execPath, ['.next/standalone/server.js'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(PORTA_AUX),
        HOSTNAME: '127.0.0.1',
        // D62: produção exige SITE_URL; loopback local.
        SITE_URL: process.env.SITE_URL ?? 'http://127.0.0.1:3000',
        DATA_DIR: join(process.cwd(), '.data-e2e', 'status-only'),
      },
      stdio: 'ignore',
    });
    // Prontidão: /api/health responde (o status NUNCA derruba o healthcheck).
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${PORTA_AUX}/api/health`);
        if (res.ok) return;
      } catch {
        // ainda subindo
      }
      await new Promise((res) => setTimeout(res, 500));
    }
    throw new Error('servidor auxiliar do E2E não subiu em 30 s');
  });

  test.afterAll(async () => {
    // Protocolo: NUNCA servidor vivo — encerra e espera o processo sair.
    if (servidorAux && servidorAux.exitCode === null) {
      servidorAux.kill('SIGTERM');
    }
    for (let i = 0; i < 50; i++) {
      if (!servidorAux || servidorAux.exitCode !== null) break;
      await new Promise((res) => setTimeout(res, 100));
    }
    if (servidorAux && servidorAux.exitCode === null) servidorAux.kill('SIGKILL');
    servidorAux = null;
  });

  const ESTADOS: readonly { estado: string; url: string; porta: number; selo: string }[] = [
    { estado: 'em-dia', url: '/mega-sena/concurso/3084', porta: 3000, selo: 'Em dia' },
    {
      estado: 'fonte-indisponivel',
      url: '/quina/conferir',
      porta: 3000,
      selo: 'Fonte indisponível — exibindo o último resultado válido',
    },
    { estado: 'sem-dados', url: '/lotomania/conferir', porta: PORTA_AUX, selo: 'Sem dados ainda' },
  ];

  for (const { estado, url, porta, selo } of ESTADOS) {
    for (const largura of [360, 1280] as const) {
      for (const escuro of [false, true] as const) {
        test(`selo "${estado}" — ${largura}px ${escuro ? 'escuro' : 'claro'}`, async ({ page }) => {
          await page.setViewportSize({ width: largura, height: largura === 360 ? 640 : 800 });
          await page.emulateMedia({ colorScheme: escuro ? 'dark' : 'light' });
          await page.goto(`http://127.0.0.1:${porta}${url}`);
          const alvo = page
            .locator('p[role="status"]', { hasText: /Atualizado em|Sem dados/ })
            .first();
          await expect(alvo).toContainText(selo);
          await page.screenshot({
            path: join(
              SAIDA,
              `update-status-${estado}-${largura}-${escuro ? 'escuro' : 'claro'}.png`,
            ),
            fullPage: true,
            animations: 'disabled',
          });
        });
      }
    }
  }

  for (const largura of [360, 1280] as const) {
    for (const escuro of [false, true] as const) {
      test(`home compacta (BAIXA-3) — ${largura}px ${escuro ? 'escuro' : 'claro'}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: largura, height: largura === 360 ? 640 : 800 });
        await page.emulateMedia({ colorScheme: escuro ? 'dark' : 'light' });
        await page.goto('/');
        await expect(page.getByText('Carimbos e datas no horário de Brasília.')).toBeVisible();
        await expect(
          page.getByText(/Aguardando o resultado do concurso \d+/).first(),
        ).toBeVisible();
        await page.screenshot({
          path: join(SAIDA, `update-status-home-${largura}-${escuro ? 'escuro' : 'claro'}.png`),
          fullPage: true,
          animations: 'disabled',
        });
      });
    }
  }
});
