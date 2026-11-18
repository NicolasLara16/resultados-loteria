import { expect, test } from '@playwright/test';

/**
 * Habilitação da Lotomania (PR 3 do 3.1-5, D34 / docs/15 §6.1) contra snapshot
 * REAL em DATA_DIR=.data-e2e: fixture oficial 2997 (09/11/2026), dezenas
 * 03-09-10-11-13-17-21-30-34-35-39-45-70-73-76-78-79-81-82-98, ACUMULADA,
 * rateio de 7 faixas (20..15 acertos + zerado, D46). Nenhum dado simulado.
 * `getLatest` pode estar `ok` ou `stale` conforme o relógio (D28): os testes
 * aceitam ambos; por número (concurso passado) é deterministicamente `ok`.
 *
 * Volante (docs/11 §3.1/§7/§8.2): grade 10×10 de 100 dezenas na ordem do
 * bilhete físico — 01..99 e o "00" NO FIM; aposta FIXA de 50 dezenas;
 * Aposta-espelho (docs/12 §2.5) e faixa do zerado no resultado.
 */

const DEZENAS_2997 = [3, 9, 10, 11, 13, 17, 21, 30, 34, 35, 39, 45, 70, 73, 76, 78, 79, 81, 82, 98];
/** Complemento do sorteio em 0..99 (80 dezenas de fora; "00" = 0, D13). */
const FORA_2997 = Array.from({ length: 100 }, (_, i) => i).filter((n) => !DEZENAS_2997.includes(n));

/** Conferido PREMIADO: 17 sorteadas + 33 de fora → EXATAMENTE 17 acertos. */
const APOSTA_17 = [...DEZENAS_2997.slice(0, 17), ...FORA_2997.slice(0, 33)];
/** Jogo válido SEM prêmio: 14 sorteadas + 36 de fora → 14 acertos (buraco). */
const APOSTA_14 = [...DEZENAS_2997.slice(0, 14), ...FORA_2997.slice(0, 36)];
/** Zerado: 50 dezenas de fora → 0 acertos → faixa 7 (tier do "0 acertos"). */
const APOSTA_ZERADO = FORA_2997.slice(0, 50);

async function marcar(page: import('@playwright/test').Page, dezenas: number[]) {
  for (const d of dezenas) {
    // O "00" tem rótulo padronizado "Dezena 00" (docs/11 §8.2); as demais,
    // cardinal natural ("Dezena 3"). exact evita "Dezena 1" casar "Dezena 10".
    await page
      .getByRole('checkbox', { name: d === 0 ? 'Dezena 00' : `Dezena ${d}`, exact: true })
      .click();
  }
}

test.describe('Lotomania — páginas informativas (fixture real 2997)', () => {
  test('home e hub listam a Lotomania habilitada (acumulada)', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main a[href="/lotomania/conferir"]')).toBeVisible();
    await expect(
      page.getByText(/Último concurso disponível: 2997|Último resultado datado: 2997/),
    ).toBeVisible();

    const res = await page.goto('/lotomania');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Lotomania', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Concurso 2997/ })).toBeVisible();
    const dezenas = page.locator('ul[aria-label="Dezenas sorteadas"]');
    for (const d of DEZENAS_2997) {
      // exact: "Dezena 3" não pode casar com "Dezena 30" (match por substring).
      await expect(dezenas.getByRole('img', { name: `Dezena ${d}`, exact: true })).toBeVisible();
    }
    // 2997 ACUMULOU (0 ganhadores nas faixas 20 e 0 acertos): selo ACUMULOU.
    await expect(page.getByText('ACUMULOU').first()).toBeVisible();
    // Próximo concurso previsto (dados reais da fixture).
    await expect(page.getByText(/Próximo concurso previsto: 2998/)).toBeVisible();
    // Tema da modalidade nas páginas genéricas (docs/15 §8.4 item 2).
    await expect(page.locator('.theme-lotomania').first()).toBeVisible();
    await expect(page.getByText('Conferir apostas da Lotomania')).toBeVisible();
  });

  test('concurso 2997: breadcrumb, JSON-LD, premiação de 7 faixas e CTA; fora da faixa é 404', async ({
    page,
  }) => {
    const res = await page.goto('/lotomania/concurso/2997');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: /Lotomania · concurso 2997/ })).toBeVisible();
    await expect(page.getByText('Sorteado em 09/11/2026')).toBeVisible();
    const ld = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((els) => els.map((e) => String(e.textContent)).join(' | '));
    // D59 (docs/18 §1.6): o Event saiu do JSON-LD (WebPage no lugar); sem
    // SITE_URL no E2E o HTML não emite ld+json algum — Event NUNCA volta.
    expect(ld).not.toContain('"@type":"Event"');
    // Premiação oficial REAL (fixture 2997): faixas 2–6 com valores;
    // 20 acertos e 0 acertos com 0 ganhadores (acumuladas nesta faixa).
    await expect(page.getByText(/R\$\s*127\.895,47/).first()).toBeVisible();
    await expect(page.getByText(/R\$\s*2\.756,37/).first()).toBeVisible();
    await expect(page.getByText(/R\$\s*268,68/).first()).toBeVisible();
    await expect(page.getByText('Acumulou: sem rateio nesta faixa')).toHaveCount(2);
    await expect(page.locator('a[href="/lotomania/conferir?concurso=2997"]')).toBeVisible();
    const ausente = await page.goto('/lotomania/concurso/2996');
    expect(ausente?.status()).toBe(404);
  });

  test('histórico: 1 concurso real; página fora da faixa é 404', async ({ page }) => {
    const res = await page.goto('/lotomania/historico');
    expect(res?.status()).toBe(200);
    const cards = page.locator('h2 a', { hasText: /concurso/ });
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('2997');
    const p2 = await page.goto('/lotomania/historico/pagina/2');
    expect(p2?.status()).toBe(404);
  });
});

test.describe('Lotomania — conferidor (50 dezenas fixas, 00 no fim)', () => {
  test('grade 10×10 com 100 células, 00 no FIM e estados do painel', async ({ page }) => {
    await page.goto('/lotomania/conferir');
    await expect(
      page.getByRole('heading', { name: /Conferir apostas da Lotomania/ }),
    ).toBeVisible();
    await expect(page.getByText('Zona segura e privada')).toBeVisible();
    await expect(page.locator('[role="checkbox"]')).toHaveCount(100);
    await expect(page.locator('.volante-grid-10')).toHaveCount(1);
    // Ordem do bilhete físico (docs/11 §3.1): primeira célula é a 01, a
    // ÚLTIMA é a 00 (o domínio continua 0..99, D13).
    await expect(page.locator('[role="checkbox"]').first()).toHaveAttribute(
      'aria-label',
      'Dezena 1',
    );
    await expect(page.locator('[role="checkbox"]').last()).toHaveAttribute(
      'aria-label',
      'Dezena 00',
    );
    // Estado vazio: faltam as 50 do jogo fixo (pick 50–50, docs/15 §6.1).
    await expect(page.getByText('Marque mais 50 dezenas para um jogo válido')).toBeVisible();
    // Aposta parcial: mensagem canônica do motor para o pick fixo.
    await marcar(page, DEZENAS_2997.slice(0, 10));
    await expect(page.getByText('A aposta tem 10 dezenas; marque exatamente 50.')).toBeVisible();
  });

  test('conferido PREMIADO: 17 acertos → 1 cota de R$ 268,68 (fixture 2997)', async ({ page }) => {
    await page.goto('/lotomania/conferir');
    await marcar(page, APOSTA_17);
    await expect(page.getByText('Jogo válido. Pronto para conferir.')).toBeVisible();
    await expect(page.locator('aside[aria-label="Seu jogo"] b').nth(1)).toHaveText(/R\$\s*3,00/);
    await expect(page.getByRole('heading', { name: 'Resultado da conferência' })).toBeVisible();
    // Parecer adm-design: o label que JÁ é a contagem aparece UMA vez.
    await expect(page.getByText(/17 acertos: 1 cota/)).toBeVisible();
    await expect(page.getByText(/Estimativa total: R\$\s*268,68/)).toBeVisible();
  });

  test('jogo válido SEM prêmio (14 acertos) e LIMITE com aria-disabled nas 50 restantes', async ({
    page,
  }) => {
    await page.goto('/lotomania/conferir');
    await marcar(page, APOSTA_14);
    await expect(page.getByText('Jogo válido. Pronto para conferir.')).toBeVisible();
    await expect(page.getByText(/Não foi premiado neste concurso/)).toBeVisible();

    // Aposta fixa em 50: as outras 50 células ficam aria-disabled (sem disabled).
    await expect(page.locator('aside[aria-label="Seu jogo"] b').first()).toHaveText('50');
    await expect(page.locator('[role="checkbox"][aria-disabled="true"]')).toHaveCount(50);
    await expect(page.getByRole('button', { name: 'Surpresinha' })).toBeDisabled();

    await page
      .getByRole('group', { name: 'Ações do volante' })
      .getByRole('button', { name: 'Limpar' })
      .click();
    await expect(page.getByText('Marque mais 50 dezenas para um jogo válido')).toBeVisible();
  });

  test('faixa do ZERADO: 50 de fora → "0 acertos: 1 cota" (sem rótulo duplicado)', async ({
    page,
  }) => {
    await page.goto('/lotomania/conferir');
    await marcar(page, APOSTA_ZERADO);
    await expect(page.getByRole('heading', { name: 'Resultado da conferência' })).toBeVisible();
    await expect(page.getByText(/0 acertos: 1 cota/)).toBeVisible();
    await expect(page.getByText(/0 acertos \(0 acertos\)/)).toHaveCount(0);
    // Faixa 7 do rateio real do 2997: 0 ganhadores, prêmio R$ 0,00 (D46).
    await expect(page.getByText(/Estimativa total: R\$\s*0,00/)).toBeVisible();
  });

  test('aposta-espelho: complemento das 50 marcadas, com o 00 na espelho', async ({ page }) => {
    await page.goto('/lotomania/conferir');
    const espelho = page.getByRole('button', { name: 'Aposta-espelho' });
    // Incompleta: o espelho pressupõe a aposta completa (docs/12 §2.5).
    await expect(espelho).toBeDisabled();

    await marcar(
      page,
      Array.from({ length: 50 }, (_, i) => i + 1),
    ); // 01..50
    await espelho.click();
    await expect(page.locator('aside[aria-label="Seu jogo"] b').first()).toHaveText('50');
    // Complemento em 0..99: 0 (o "00") entra, 1 sai e as de 51..99 entram.
    await expect(page.getByRole('checkbox', { name: 'Dezena 00' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(page.getByRole('checkbox', { name: 'Dezena 1', exact: true })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await expect(page.getByRole('checkbox', { name: 'Dezena 51', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    // A espelho é conferida igual às outras (76,78,79,81,82,98 sorteadas).
    await expect(page.getByText(/Não foi premiado neste concurso/)).toBeVisible();
  });

  test('GameSelector: Mega, Quina, Lotofácil e Lotomania linkáveis; demais "em breve"', async ({
    page,
  }) => {
    await page.goto('/lotomania/conferir');
    const nav = page.getByRole('navigation', { name: 'Modalidades do conferidor' });
    await expect(nav.locator('a[href="/mega-sena/conferir"]')).toBeVisible();
    await expect(nav.locator('a[href="/quina/conferir"]')).toBeVisible();
    await expect(nav.locator('a[href="/lotofacil/conferir"]')).toBeVisible();
    await expect(nav.locator('a[href="/lotomania/conferir"]')).toBeVisible();
    await expect(nav.locator('a[href="/lotomania/conferir"]')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(nav.getByText(/Lotomania · em breve/)).toHaveCount(0);
    await expect(nav.getByText(/Dupla Sena · em breve/)).toBeVisible();
  });

  test('concurso inexistente via ?concurso=N mostra aviso com link', async ({ page }) => {
    const res = await page.goto('/lotomania/conferir?concurso=9999');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Concurso não encontrado' })).toBeVisible();
    await expect(page.locator('a[href="/lotomania/conferir"]').last()).toBeVisible();
  });

  test('sem overflow horizontal em 360px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    for (const rota of ['/', '/lotomania', '/lotomania/concurso/2997', '/lotomania/conferir']) {
      await page.goto(rota);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `overflow horizontal em ${rota}`).toBeLessThanOrEqual(2);
    }
  });

  test('células da grade 10×10 em 360px têm alvo >= 24px (WCAG 2.5.8)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/lotomania/conferir');
    const tamanho = await page
      .getByRole('checkbox', { name: 'Dezena 1', exact: true })
      .boundingBox();
    expect(tamanho, 'célula da Lotomania em 360px').not.toBeNull();
    expect(tamanho!.width).toBeGreaterThanOrEqual(24);
    expect(tamanho!.height).toBeGreaterThanOrEqual(24);
  });

  test('valor da aposta no LIMITE cabe no card em 360px (parecer adm-design)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/lotomania/conferir');
    await marcar(page, APOSTA_14);
    // Valor da aposta fixa: R$ 3,00 (rules.price, D27) — nada vaza do card.
    const valor = await page.locator('aside[aria-label="Seu jogo"] b').nth(1).textContent();
    expect(valor).toMatch(/R\$\s*3,00/);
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
