import { expect, test } from '@playwright/test';

/**
 * Habilitação da Lotofácil (PR 2 do 3.1-5, D34 / docs/15 §8.3) contra snapshot
 * REAL em DATA_DIR=.data-e2e: fixture oficial 3826 (10/11/2026), dezenas
 * 01-02-03-05-08-09-12-13-15-18-19-21-22-24-25, não acumulado, 5 faixas
 * (15..11 acertos). Nenhum dado simulado.
 * `getLatest` pode estar `ok` ou `stale` conforme o relógio (D28): os testes
 * aceitam ambos; por número (concurso passado) é deterministicamente `ok`.
 */

const DEZENAS_3826 = [1, 2, 3, 5, 8, 9, 12, 13, 15, 18, 19, 21, 22, 24, 25];
/** As 10 dezenas NÃO sorteadas do universo 1–25 (T8: piso de acertos = 5). */
const FORA_3826 = [4, 6, 7, 10, 11, 14, 16, 17, 20, 23];

async function marcar(page: import('@playwright/test').Page, dezenas: number[]) {
  for (const d of dezenas) {
    await page.getByRole('checkbox', { name: `Dezena ${d}`, exact: true }).click();
  }
}

test.describe('Lotofácil — páginas informativas (fixture real 3826)', () => {
  test('home e hub listam a Lotofácil habilitada', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main a[href="/lotofacil/conferir"]')).toBeVisible();
    await expect(
      page.getByText(/Último concurso disponível: 3826|Último resultado datado: 3826/),
    ).toBeVisible();

    const res = await page.goto('/lotofacil');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Lotofácil', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Concurso 3826/ })).toBeVisible();
    const dezenas = page.locator('ul[aria-label="Dezenas sorteadas"]');
    for (const d of DEZENAS_3826) {
      // exact: "Dezena 1" não pode casar com "Dezena 12" (match por substring).
      await expect(dezenas.getByRole('img', { name: `Dezena ${d}`, exact: true })).toBeVisible();
    }
    // 3826 NÃO acumulou (3 ganhadores na faixa principal): sem selo ACUMULOU.
    await expect(page.getByText('ACUMULOU')).toHaveCount(0);
    // Próximo concurso previsto (dados reais da fixture).
    await expect(page.getByText(/Próximo concurso previsto: 3827/)).toBeVisible();
    // Tema da modalidade nas páginas genéricas (docs/15 §8.4 item 2).
    await expect(page.locator('.theme-lotofacil').first()).toBeVisible();
    await expect(page.getByText('Conferir apostas da Lotofácil')).toBeVisible();
  });

  test('concurso 3826: breadcrumb, JSON-LD, premiação e CTA; fora da faixa é 404', async ({
    page,
  }) => {
    const res = await page.goto('/lotofacil/concurso/3826');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: /Lotofácil · concurso 3826/ })).toBeVisible();
    await expect(page.getByText('Sorteado em 10/11/2026')).toBeVisible();
    const ld = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((els) => els.map((e) => String(e.textContent)).join(' | '));
    // D59 (docs/18 §1.6): o Event saiu do JSON-LD (WebPage no lugar); sem
    // SITE_URL no E2E o HTML não emite ld+json algum — Event NUNCA volta.
    expect(ld).not.toContain('"@type":"Event"');
    // Premiação oficial: 5 faixas do rateio real (R$ 408.185,03 para 15 acertos).
    await expect(page.getByText(/R\$\s*408\.185,03/).first()).toBeVisible();
    await expect(page.locator('a[href="/lotofacil/conferir?concurso=3826"]')).toBeVisible();
    const ausente = await page.goto('/lotofacil/concurso/3800');
    expect(ausente?.status()).toBe(404);
  });

  test('histórico: 1 concurso real; página fora da faixa é 404', async ({ page }) => {
    const res = await page.goto('/lotofacil/historico');
    expect(res?.status()).toBe(200);
    const cards = page.locator('h2 a', { hasText: /concurso/ });
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('3826');
    const p2 = await page.goto('/lotofacil/historico/pagina/2');
    expect(p2?.status()).toBe(404);
  });
});

test.describe('Lotofácil — conferidor (regras de 15 a 20 dezenas)', () => {
  test('grade 1–25, estados e faixas oficiais', async ({ page }) => {
    await page.goto('/lotofacil/conferir');
    await expect(
      page.getByRole('heading', { name: /Conferir apostas da Lotofácil/ }),
    ).toBeVisible();
    await expect(page.getByText('Zona segura e privada')).toBeVisible();
    await expect(page.locator('[role="checkbox"]')).toHaveCount(25);
    // Estado vazio: faltam as 15 do jogo mínimo (pick.min, docs/15 §8.3 estado 1).
    await expect(page.getByText('Marque mais 15 dezenas para um jogo válido')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Dezena 25' })).toBeVisible();

    // Mínimo válido: as 15 dezenas sorteadas → 1 jogo, R$ 3,50, faixa 15 acertos.
    await marcar(page, DEZENAS_3826);
    await expect(page.getByText('Jogo válido. Pronto para conferir.')).toBeVisible();
    await expect(page.locator('aside[aria-label="Seu jogo"] b').nth(1)).toHaveText(/R\$\s*3,50/);
    await expect(page.getByRole('heading', { name: 'Resultado da conferência' })).toBeVisible();
    // Parecer adm-design: o label que JÁ é a contagem aparece UMA vez.
    await expect(page.getByText(/15 acertos: 1 cota/)).toBeVisible();

    // Aposta múltipla (docs/15 §8.3 estado 4): 16 dezenas → 16 jogos, R$ 56,00;
    // 15 sorteadas + 1 fora → 1 faixa de 15 + 15 de 14 (oráculo do docs/12 §2.9).
    await marcar(page, [4]);
    await expect(page.locator('aside[aria-label="Seu jogo"] b').nth(1)).toHaveText(/R\$\s*56,00/);
    await expect(page.getByText(/14 acertos: 15 cotas/)).toBeVisible();
    await expect(page.getByText(/14 acertos \(14 acertos\)/)).toHaveCount(0);

    await page
      .getByRole('group', { name: 'Ações do volante' })
      .getByRole('button', { name: 'Limpar' })
      .click();
    await expect(page.getByText('Marque mais 15 dezenas para um jogo válido')).toBeVisible();

    // Aposta sem prêmio: 10 dezenas de fora + 5 sorteadas = 5 acertos (< 11).
    await marcar(page, [...FORA_3826, 1, 2, 3, 5, 8]);
    await expect(page.getByText(/Não foi premiado neste concurso/)).toBeVisible();
  });

  test('limite de 20 dezenas: 15.504 jogos, R$ 54.264,00 e aria-disabled', async ({ page }) => {
    await page.goto('/lotofacil/conferir');
    await marcar(
      page,
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    await expect(page.getByText('Limite de 20 dezenas atingido')).toBeVisible();
    await expect(page.locator('aside[aria-label="Seu jogo"] b').nth(1)).toHaveText(
      /R\$\s*54\.264,00/,
    );
    const vigesimaPrimeira = page.getByRole('checkbox', { name: 'Dezena 21', exact: true });
    await expect(vigesimaPrimeira).toHaveAttribute('aria-disabled', 'true');
    await vigesimaPrimeira.click({ force: true });
    await expect(page.locator('aside[aria-label="Seu jogo"] b').first()).toHaveText('20');
  });

  test('GameSelector: Mega, Quina, Lotofácil e Lotomania linkáveis; demais "em breve"', async ({
    page,
  }) => {
    await page.goto('/lotofacil/conferir');
    const nav = page.getByRole('navigation', { name: 'Modalidades do conferidor' });
    await expect(nav.locator('a[href="/mega-sena/conferir"]')).toBeVisible();
    await expect(nav.locator('a[href="/quina/conferir"]')).toBeVisible();
    await expect(nav.locator('a[href="/lotofacil/conferir"]')).toBeVisible();
    // PR 3 do 3.1-5: a Lotomania perde o "em breve" e ganha link nativo.
    await expect(nav.locator('a[href="/lotomania/conferir"]')).toBeVisible();
    await expect(nav.getByText(/Lotomania · em breve/)).toHaveCount(0);
    await expect(nav.getByText(/Dupla Sena · em breve/)).toBeVisible();
  });

  test('concurso inexistente via ?concurso=N mostra aviso com link', async ({ page }) => {
    const res = await page.goto('/lotofacil/conferir?concurso=9999');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Concurso não encontrado' })).toBeVisible();
    await expect(page.locator('a[href="/lotofacil/conferir"]').last()).toBeVisible();
  });

  test('sem overflow horizontal em 360px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    for (const rota of ['/', '/lotofacil', '/lotofacil/concurso/3826', '/lotofacil/conferir']) {
      await page.goto(rota);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `overflow horizontal em ${rota}`).toBeLessThanOrEqual(2);
    }
  });

  test('células da grade 5×5 em 360px têm alvo >= 24px (WCAG 2.5.8)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/lotofacil/conferir');
    const tamanho = await page
      .getByRole('checkbox', { name: 'Dezena 1', exact: true })
      .boundingBox();
    expect(tamanho, 'célula da Lotofácil em 360px').not.toBeNull();
    expect(tamanho!.width).toBeGreaterThanOrEqual(24);
    expect(tamanho!.height).toBeGreaterThanOrEqual(24);
  });

  test('grade 5×5 limitada no desktop (docs/15 §8.3: células ~72–78px)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/lotofacil/conferir');
    const tamanho = await page
      .getByRole('checkbox', { name: 'Dezena 1', exact: true })
      .boundingBox();
    expect(tamanho, 'célula da Lotofácil em 1280px').not.toBeNull();
    // Limite da spec (docs/15 §8.3): ~72–78px de diâmetro no desktop.
    expect(tamanho!.width).toBeLessThanOrEqual(80);
  });

  test('valor da aposta no LIMITE cabe no card em 360px (parecer adm-design)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/lotofacil/conferir');
    await marcar(
      page,
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    const valor = await page.locator('aside[aria-label="Seu jogo"] b').nth(1).textContent();
    expect(valor).toMatch(/R\$\s*54\.264,00/);
    // Sem corte: o valor fica DENTRO da borda do aside, sem rolagem horizontal.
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
