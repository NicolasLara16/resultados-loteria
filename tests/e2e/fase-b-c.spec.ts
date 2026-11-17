import { expect, test } from '@playwright/test';

/**
 * Fases B e C (docs/10 §2/§3) contra um snapshot REAL em DATA_DIR=.data-e2e
 * (webServer do Playwright), gerado pelo store a partir das fixtures oficiais
 * do L4 (docs/09 §8). O concurso 3084 é REAL (servicebus2, 12/11/2026):
 * dezenas 06-14-22-30-31-37, 1 ganhador de Sena (R$ 3.287.949,91).
 * Nenhum dado fictício nestes testes; ok/stale depende do relógio (docs/09
 * §2.3) e os testes aceitam ambos.
 */

const DEZENAS_3084 = [6, 14, 22, 30, 31, 37];
const DEZENAS_FORA = [1, 2, 3, 4, 5, 60];

async function marcarDezenas(page: import('@playwright/test').Page, dezenas: number[]) {
  for (const d of dezenas) {
    await page.getByRole('checkbox', { name: new RegExp(`^Dezena ${d}(, marcada)?$`) }).click();
  }
}

test.describe('Fase B — páginas informativas (fixtures reais)', () => {
  test('home lista o concurso 3084 da Mega-Sena', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Portal de Loterias', level: 1 })).toBeVisible();
    // ok ou stale (docs/09 §2.3: regra depende do relógio); o concurso é o 3084 real.
    // A home tem um card por modalidade habilitada (Mega, Quina, Lotofácil e
    // Lotomania): ambas podem estar `stale`, então o seletor é não-estrito.
    // Etapa 0 (docs/17 §3.2): o selo do UpdateStatus assumiu o estado do card
    // ("Aguardando o resultado do concurso N" no stale por data).
    await expect(
      page.getByText(/Último concurso disponível: 3084|Último resultado datado: 3084/).first(),
    ).toBeVisible();
  });

  test('hub /mega-sena: concurso 3084, dezenas e premiação oficial', async ({ page }) => {
    const res = await page.goto('/mega-sena');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: /Concurso 3084/ })).toBeVisible();
    const dezenas = page.locator('ul[aria-label="Dezenas sorteadas"]');
    for (const d of [6, 14, 22, 30, 31, 37]) {
      // Ball é role=img com aria-label do número natural (docs/02 §5).
      await expect(dezenas.getByRole('img', { name: `Dezena ${d}` })).toBeVisible();
    }
    // Valor REAL do rateio do 3084 (fixture, com fonte):
    await expect(page.getByText('3.287.949,91')).toBeVisible();
    // CTA para o conferidor (D21: <a href> de documento completo).
    await expect(page.getByText('Conferir apostas da Mega-Sena')).toBeVisible();
  });

  test('concurso 3084: breadcrumb, JSON-LD Event/Breadcrumb e ContestNav', async ({ page }) => {
    const res = await page.goto('/mega-sena/concurso/3084');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: /Mega-Sena · concurso 3084/ })).toBeVisible();
    await expect(page.getByText('Sorteado em 10/11/2026')).toBeVisible();
    // JSON-LD (docs/10 §6.3): Event com a data real + BreadcrumbList.
    const ld = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((els) => els.map((e) => String(e.textContent)).join(' | '));
    expect(ld).toContain('"@type":"Event"');
    expect(ld).toContain('2026-11-10');
    expect(ld).toContain('"@type":"BreadcrumbList"');
    // ContestNav (docs/09 §9 item 4): prev derivado do snapshot — 3083 existe
    // no snapshot real; 3084 é o último → sem href /3085 (Próximo desabilitado).
    await expect(page.locator('a[href="/mega-sena/concurso/3083"]')).toBeVisible();
    await expect(page.locator('a[href="/mega-sena/concurso/3085"]')).toHaveCount(0);
    // Página fora da faixa do snapshot → 404 real (docs/10 §4).
    const ausente = await page.goto('/mega-sena/concurso/3079');
    expect(ausente?.status()).toBe(404);
  });

  test('histórico: concursos reais 3080–3084 ordenados, e página fora da faixa = 404', async ({
    page,
  }) => {
    const res = await page.goto('/mega-sena/historico');
    expect(res?.status()).toBe(200);
    const cards = page.locator('h2 a', { hasText: /concurso/ });
    await expect(cards).toHaveCount(5); // 3084..3080 (fixtures reais, contínuos)
    await expect(cards.first()).toContainText('3084'); // decrescente
    // pageSize 20 e 5 concursos: 1 página total; /pagina/2 é 404 real.
    const p2 = await page.goto('/mega-sena/historico/pagina/2');
    expect(p2?.status()).toBe(404);
  });
});

test.describe('Fase C — conferidor individual (concurso 3084 real)', () => {
  test('fluxo completo: Sena, destaque dos acertos, limpar e não premiado', async ({ page }) => {
    await page.goto('/mega-sena/conferir');
    await expect(
      page.getByRole('heading', { name: /Conferir apostas da Mega-Sena/ }),
    ).toBeVisible();
    await expect(page.getByText('Zona segura e privada')).toBeVisible();
    await expect(page.getByText(/Conferindo contra o concurso 3084/)).toBeVisible();
    await expect(page.getByText('Marque mais 6 dezenas para um jogo válido')).toBeVisible();

    // Marca as 6 dezenas REAIS do concurso → Sena (1 cota, valor do fixture).
    await marcarDezenas(page, DEZENAS_3084);
    const resultado = page.getByRole('heading', { name: 'Resultado da conferência' });
    await expect(resultado).toBeVisible();
    const faixaSena = page.getByRole('listitem').filter({ hasText: /Sena \(6 acertos\): 1 cota/ });
    await expect(faixaSena).toContainText('3.287.949,91');
    await expect(page.getByText(/Estimativa total: R\$ 3\.287\.949,91/)).toBeVisible();
    // Dezenas acertadas destacadas com o estilo hit (docs/10 §3.6).
    await expect(page.getByRole('checkbox', { name: /^Dezena 6(, marcada)?$/ })).toHaveClass(
      /bg-success/,
    );
    await expect(page.getByText('Estimativa total')).toBeVisible();

    // Limpar zera a aposta e o contador volta ao estado inicial.
    // MV2-03: o Limpar fica no grupo "Ações do volante" (o sticky bar tem o seu).
    await page
      .getByRole('group', { name: 'Ações do volante' })
      .getByRole('button', { name: 'Limpar' })
      .click();
    await expect(page.getByText('Marque mais 6 dezenas para um jogo válido')).toBeVisible();

    // Aposta sem acertos → mensagem amigável "Não foi premiado".
    await marcarDezenas(page, DEZENAS_FORA);
    await expect(page.getByText(/Não foi premiado neste concurso/)).toBeVisible();

    // Limpeza final: a aposta some (nada persistido).
    await page
      .getByRole('group', { name: 'Ações do volante' })
      .getByRole('button', { name: 'Limpar' })
      .click();
    await expect(page.getByText('Marque mais 6 dezenas para um jogo válido')).toBeVisible();
  });

  test('faixa 6–20: 20 dezenas = 38.760 jogos e o 21º clique é no-op', async ({ page }) => {
    await page.goto('/mega-sena/conferir');
    await marcarDezenas(
      page,
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    await expect(page.getByText('Limite de 20 dezenas atingido')).toBeVisible();
    await expect(page.getByText('R$\u00A0232.560,00')).toBeVisible();
    // 21ª dezena: aria-disabled (B6) e o clique é ignorado — contador não muda.
    const vigesimaPrimeira = page.getByRole('checkbox', { name: /^Dezena 21$/ });
    await expect(vigesimaPrimeira).toHaveAttribute('aria-disabled', 'true');
    await vigesimaPrimeira.click({ force: true });
    // Contador do painel (o summary "Ver N dezenas marcadas" do mobile também
    // contém o texto — por isso o escopo no <small> do cartão de estatística).
    await expect(
      page.locator('aside[aria-label="Seu jogo"] small', { hasText: 'Dezenas marcadas' }),
    ).toBeVisible();
    await expect(page.locator('aside[aria-label="Seu jogo"] b').first()).toHaveText('20');
  });

  test('privacidade: nenhuma aposta/dezena sai do navegador durante o fluxo', async ({ page }) => {
    const hosts = new Set<string>();
    const suspeitos: string[] = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      if (url.hostname !== '127.0.0.1') hosts.add(url.hostname);
      if (req.method() !== 'GET' && req.method() !== 'HEAD') {
        suspeitos.push(`${req.method()} ${url.pathname}`);
      }
      // Dezenas marcadas nunca aparecem em query string de requisição.
      if (/dezena=|numbers=|bet=/i.test(url.search))
        suspeitos.push(`query ${url.pathname}${url.search}`);
    });
    await page.goto('/mega-sena/conferir');
    await marcarDezenas(page, [...DEZENAS_3084]);
    await expect(page.getByRole('heading', { name: 'Resultado da conferência' })).toBeVisible();
    await expect(suspeitos).toEqual([]);
    expect([...hosts]).toEqual([]);
  });
});

test.describe('Fase B/C — responsividade 360px (docs/02 §5.2 mobile-first)', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('sem overflow horizontal em home, concurso e conferidor', async ({ page }) => {
    for (const rota of ['/', '/mega-sena', '/mega-sena/concurso/3084', '/mega-sena/conferir']) {
      await page.goto(rota);
      await page
        .waitForFunction(() => !!document.querySelector('next-route-announcer'), undefined, {
          timeout: 30000,
        })
        .catch(() => {});
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `overflow horizontal em ${rota}`).toBeLessThanOrEqual(2);
    }
  });

  test('valor da aposta no LIMITE (R$ 232.560,00) cabe no card em 360px (parecer adm-design)', async ({
    page,
  }) => {
    await page.goto('/mega-sena/conferir');
    await marcarDezenas(
      page,
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    const valor = await page.locator('aside[aria-label="Seu jogo"] b').nth(1).textContent();
    expect(valor).toMatch(/R\$\s*232\.560,00/);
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
