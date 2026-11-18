import { expect, test } from '@playwright/test';

/**
 * Habilitação da Quina (PR D34 / docs/15 §8) contra snapshot REAL em
 * DATA_DIR=.data-e2e: fixture oficial 7164 (10/11/2026), dezenas
 * 26-30-50-62-65, acumulado, 4 faixas. Nenhum dado simulado.
 * `getLatest` pode estar `ok` ou `stale` conforme o relógio (D28): os testes
 * aceitam ambos; por número (concurso passado) é deterministicamente `ok`.
 */

const DEZENAS_7164 = [26, 30, 50, 62, 65];
const FORA = [7, 13, 21, 34, 48]; // 0 acertos contra 7164

async function marcar(page: import('@playwright/test').Page, dezenas: number[]) {
  for (const d of dezenas) {
    await page.getByRole('checkbox', { name: `Dezena ${d}`, exact: true }).click();
  }
}

test.describe('Quina — páginas informativas (fixture real 7164)', () => {
  test('home e hub listam a Quina habilitada', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main a[href="/quina/conferir"]')).toBeVisible();
    await expect(
      page.getByText(/Último concurso disponível: 7164|Último resultado datado: 7164/),
    ).toBeVisible();

    const res = await page.goto('/quina');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Quina', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Concurso 7164/ })).toBeVisible();
    const dezenas = page.locator('ul[aria-label="Dezenas sorteadas"]');
    for (const d of DEZENAS_7164) {
      await expect(dezenas.getByRole('img', { name: `Dezena ${d}` })).toBeVisible();
    }
    await expect(page.getByText('ACUMULOU').first()).toBeVisible();
    // Tema da modalidade nas páginas genéricas (docs/15 §8.4 item 2).
    await expect(page.locator('.theme-quina').first()).toBeVisible();
    await expect(page.getByText('Conferir apostas da Quina')).toBeVisible();
  });

  test('concurso 7164: breadcrumb, JSON-LD e CTA; fora da faixa é 404', async ({ page }) => {
    const res = await page.goto('/quina/concurso/7164');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: /Quina · concurso 7164/ })).toBeVisible();
    await expect(page.getByText('Sorteado em 10/11/2026')).toBeVisible();
    const ld = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((els) => els.map((e) => String(e.textContent)).join(' | '));
    // D59 (docs/18 §1.6): o Event saiu do JSON-LD (WebPage no lugar); sem
    // SITE_URL no E2E o HTML não emite ld+json algum — Event NUNCA volta.
    expect(ld).not.toContain('"@type":"Event"');
    await expect(page.locator('a[href="/quina/conferir?concurso=7164"]')).toBeVisible();
    const ausente = await page.goto('/quina/concurso/7000');
    expect(ausente?.status()).toBe(404);
  });

  test('histórico: 1 concurso real; página fora da faixa é 404', async ({ page }) => {
    const res = await page.goto('/quina/historico');
    expect(res?.status()).toBe(200);
    const cards = page.locator('h2 a', { hasText: /concurso/ });
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('7164');
    const p2 = await page.goto('/quina/historico/pagina/2');
    expect(p2?.status()).toBe(404);
  });
});

test.describe('Quina — conferidor (regras de 5 a 15 dezenas)', () => {
  test('grade 1–80, estados e faixas oficiais', async ({ page }) => {
    await page.goto('/quina/conferir');
    await expect(page.getByRole('heading', { name: /Conferir apostas da Quina/ })).toBeVisible();
    await expect(page.getByText('Zona segura e privada')).toBeVisible();
    await expect(page.locator('[role="checkbox"]')).toHaveCount(80);
    await expect(page.getByText('Marque mais 5 dezenas para um jogo válido')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Dezena 80' })).toBeVisible();

    // Mínimo válido: 5 dezenas sorteadas → 1 jogo, R$ 3,00, faixa Quina.
    await marcar(page, DEZENAS_7164);
    await expect(page.getByText('Jogo válido. Pronto para conferir.')).toBeVisible();
    await expect(page.locator('aside[aria-label="Seu jogo"] b').nth(1)).toHaveText(/R\$\s*3,00/);
    await expect(page.getByRole('heading', { name: 'Resultado da conferência' })).toBeVisible();
    await expect(page.getByText(/Quina \(5 acertos\): 1 cota/)).toBeVisible();
    // Com 5 dezenas (todas sorteadas), só a faixa Quina premia (oráculo §2.9).

    // T11: 6 dezenas com 5 acertos → 1 quina + 5 quadras (docs/00 §12).
    await marcar(page, [1]);
    await expect(page.getByText(/Quadra \(4 acertos\): 5 cotas/)).toBeVisible();
    await expect(page.getByText(/Terno \(3 acertos\): sem prêmio nesta faixa/)).toBeVisible();

    await page
      .getByRole('group', { name: 'Ações do volante' })
      .getByRole('button', { name: 'Limpar' })
      .click();
    await expect(page.getByText('Marque mais 5 dezenas para um jogo válido')).toBeVisible();

    // Sem acertos: mensagem amigável.
    await marcar(page, FORA);
    await expect(page.getByText(/Não foi premiado neste concurso/)).toBeVisible();
  });

  test('aposta múltipla: 7 dezenas = 21 jogos = R$ 63,00', async ({ page }) => {
    await page.goto('/quina/conferir');
    await marcar(page, [...DEZENAS_7164, 1, 2]);
    await expect(page.locator('aside[aria-label="Seu jogo"] b').nth(1)).toHaveText(/R\$\s*63,00/);
    await expect(page.getByText('21 jogos', { exact: false }).first()).toBeVisible();
  });

  test('limite de 15 dezenas: 3.003 jogos, R$ 9.009,00 e aria-disabled', async ({ page }) => {
    await page.goto('/quina/conferir');
    await marcar(
      page,
      Array.from({ length: 15 }, (_, i) => i + 1),
    );
    await expect(page.getByText('Limite de 15 dezenas atingido')).toBeVisible();
    await expect(page.locator('aside[aria-label="Seu jogo"] b').nth(1)).toHaveText(
      /R\$\s*9\.009,00/,
    );
    const decimaSexta = page.getByRole('checkbox', { name: 'Dezena 16', exact: true });
    await expect(decimaSexta).toHaveAttribute('aria-disabled', 'true');
    await decimaSexta.click({ force: true });
    await expect(page.locator('aside[aria-label="Seu jogo"] b').first()).toHaveText('15');
  });

  test('GameSelector: Mega, Quina, Lotofácil e Lotomania linkáveis; demais "em breve"', async ({
    page,
  }) => {
    await page.goto('/quina/conferir');
    const nav = page.getByRole('navigation', { name: 'Modalidades do conferidor' });
    await expect(nav.locator('a[href="/mega-sena/conferir"]')).toBeVisible();
    await expect(nav.locator('a[href="/quina/conferir"]')).toBeVisible();
    // PR 2 do 3.1-5: a Lotofácil perde o "em breve" e ganha link nativo.
    await expect(nav.locator('a[href="/lotofacil/conferir"]')).toBeVisible();
    await expect(nav.getByText(/Lotofácil · em breve/)).toHaveCount(0);
    // PR 3 do 3.1-5: a Lotomania perde o "em breve" e ganha link nativo.
    await expect(nav.locator('a[href="/lotomania/conferir"]')).toBeVisible();
    await expect(nav.getByText(/Lotomania · em breve/)).toHaveCount(0);
    await expect(nav.getByText(/Dupla Sena · em breve/)).toBeVisible();
  });

  test('concurso inexistente via ?concurso=N mostra aviso com link', async ({ page }) => {
    const res = await page.goto('/quina/conferir?concurso=9999');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Concurso não encontrado' })).toBeVisible();
    await expect(page.locator('a[href="/quina/conferir"]').last()).toBeVisible();
  });

  test('sem overflow horizontal em 360px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    for (const rota of ['/', '/quina', '/quina/concurso/7164', '/quina/conferir']) {
      await page.goto(rota);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `overflow horizontal em ${rota}`).toBeLessThanOrEqual(2);
    }
  });

  test('células da grade 10-col em 360px têm alvo >= 24px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/quina/conferir');
    const tamanho = await page
      .getByRole('checkbox', { name: 'Dezena 1', exact: true })
      .boundingBox();
    expect(tamanho, 'célula da Quina em 360px').not.toBeNull();
    expect(tamanho!.width).toBeGreaterThanOrEqual(24);
    expect(tamanho!.height).toBeGreaterThanOrEqual(24);
  });

  test('valor da aposta no LIMITE cabe no card em 360px (parecer adm-design)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/quina/conferir');
    await marcar(
      page,
      Array.from({ length: 15 }, (_, i) => i + 1),
    );
    const valor = await page.locator('aside[aria-label="Seu jogo"] b').nth(1).textContent();
    expect(valor).toMatch(/R\$\s*9\.009,00/);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, 'overflow horizontal em 360px com o limite marcado').toBeLessThanOrEqual(2);
    const caixaValor = await page.locator('aside[aria-label="Seu jogo"] b').nth(1).boundingBox();
    const caixaAside = await page.locator('aside[aria-label="Seu jogo"]').boundingBox();
    expect(caixaValor && caixaAside).toBeTruthy();
    expect(caixaValor!.x + caixaValor!.width).toBeLessThanOrEqual(
      caixaAside!.x + caixaAside!.width,
    );
  });
});
