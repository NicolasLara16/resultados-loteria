import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { EDITORIAL_NOVAS } from '../../src/components/lottery/editorial-registry';
import { listEnabled } from '../../src/lotteries/core/registry';

/**
 * A11y (docs/05 C0, docs/15 §8.4 item 6): axe sem violações nas páginas-chave,
 * em WCAG 2.x A/AA (tags wcag2a, wcag2aa). As rotas das modalidades
 * habilitadas no ciclo 3.1 (Quina, Lotofácil e Lotomania) são varridas TAMBÉM
 * em `colorScheme: 'dark'` — o papel do volante escurece (docs/15 §8.4 item 1)
 * e o contraste precisa continuar AA.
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
  '/quina',
  '/quina/concurso/7164',
  '/quina/historico',
  '/quina/conferir',
  '/lotofacil',
  '/lotofacil/concurso/3826',
  '/lotofacil/historico',
  '/lotofacil/conferir',
  '/lotomania',
  '/lotomania/concurso/2997',
  '/lotomania/historico',
  '/lotomania/conferir',
  '/rota-inexistente-404',
];

test.describe('axe sem violações (C0/Fase B/C/3.1 — modo claro)', () => {
  for (const rota of ROTAS_AXE) {
    test(`sem violações em ${rota}`, async ({ page }) => {
      await scan(page, rota);
    });
  }
});

test.describe('axe sem violações nas rotas da Quina, da Lotofácil e da Lotomania (modo escuro)', () => {
  test.use({ colorScheme: 'dark' });
  for (const rota of [
    '/quina',
    '/quina/concurso/7164',
    '/quina/historico',
    '/quina/conferir',
    '/lotofacil',
    '/lotofacil/concurso/3826',
    '/lotofacil/historico',
    '/lotofacil/conferir',
    '/lotomania',
    '/lotomania/concurso/2997',
    '/lotomania/historico',
    '/lotomania/conferir',
  ]) {
    test(`sem violações no dark em ${rota}`, async ({ page }) => {
      await scan(page, rota);
    });
  }
});

/**
 * Etapa L (docs/18 §4 linha 15): axe TAMBÉM nas 5 rotas editoriais de cada
 * modalidade habilitada (parametrizado por listEnabled(), docs/18 §7 ressalva
 * 2) e nas institucionais, nos modos claro e escuro. O preview do carrossel
 * de anúncios depende da 5A (parada) e fica pendente.
 */
const ROTAS_EDITORIAIS = listEnabled().flatMap((m) =>
  EDITORIAL_NOVAS.map((pagina) => `/${m.slug}/${pagina}`),
);
const ROTAS_INSTITUCIONAIS = ['/sobre', '/contato', '/termos-de-uso', '/politica-de-privacidade'];

test.describe('axe sem violações nas rotas editoriais e institucionais (etapa L — claro)', () => {
  for (const rota of [...ROTAS_EDITORIAIS, ...ROTAS_INSTITUCIONAIS]) {
    test(`sem violações em ${rota}`, async ({ page }) => {
      await scan(page, rota);
    });
  }
});

test.describe('axe sem violações nas rotas editoriais (etapa L — escuro)', () => {
  test.use({ colorScheme: 'dark' });
  for (const rota of ROTAS_EDITORIAIS) {
    test(`sem violações no dark em ${rota}`, async ({ page }) => {
      await scan(page, rota);
    });
  }
});
