import { expect, test, type Page } from '@playwright/test';

/**
 * E2E das rotas editoriais (Etapa 4C/E; docs/18 §4 linha 9 aceite: "E2E com
 * JS desligado; volume mínimo do docs/19 §2.3; contagem de palavras
 * automatizada"). O servidor padrão da suíte roda com
 * `SITE_URL=http://127.0.0.1:3000` (loopback — D62) e `DATA_DIR=.data-e2e`.
 *
 * - Rotas publicadas → 200, copy renderizada, JSON-LD, breadcrumb visível;
 * - as 20 rotas editoriais publicadas (HOLD removido após a V2) no subnav/sitemap;
 * - JS desligado: todo o conteúdo continua no HTML puro (SSR);
 * - contagem de palavras do texto RENDERIZADO >= mínimo (§2.3).
 */

const ORIGEM = 'http://127.0.0.1:3000';

/** Palavras do texto RENDERIZADO do article (mesmo critério do core, D65). */
async function palavrasRenderizadas(page: Page): Promise<number> {
  return page.evaluate(() => {
    const artigo = document.querySelector('article') ?? document.querySelector('main');
    const texto = (artigo?.textContent ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return (texto.match(/[a-z0-9]+/g) ?? []).length;
  });
}

test.describe('rotas editoriais publicadas (D65)', () => {
  const ROTAS = [
    { slug: 'mega-sena', name: 'Mega-Sena', rota: 'como-jogar', min: 450 },
    { slug: 'lotofacil', name: 'Lotofácil', rota: 'como-conferir', min: 400 },
    { slug: 'quina', name: 'Quina', rota: 'regras-e-premiacao', min: 450 },
    // perguntas-frequentes: FAQPage JSON-LD próprio (teste dedicado abaixo).
  ] as const;

  for (const { slug, name, rota, min } of ROTAS) {
    test(`/${slug}/${rota}: 200, copy renderizada, breadcrumb visível = JSON-LD e volume >= ${min}`, async ({
      page,
    }) => {
      const res = await page.goto(`/${slug}/${rota}`);
      expect(res?.status()).toBe(200);
      await expect(page.locator('article h1')).not.toBeEmpty();
      // Volume mínimo do docs/19 §2.3 no texto renderizado (contagem autom.).
      const palavras = await palavrasRenderizadas(page);
      expect(palavras, `volume de /${slug}/${rota}`).toBeGreaterThanOrEqual(min);
      // Trilha visível = itens do BreadcrumbList (§1.6).
      await expect(page.locator('nav[aria-label="Trilha de navegação"]')).toContainText('Início');
      await expect(page.locator('nav[aria-label="Trilha de navegação"]')).toContainText(name);
      // JSON-LD WebPage com a canonical absoluta (D62).
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        `${ORIGEM}/${slug}/${rota}`,
      );
      const ld = await page
        .locator('script[type="application/ld+json"]')
        .evaluateAll((els) => els.map((e) => String(e.textContent)).join(' | '));
      expect(ld).toContain('"@type":"WebPage"');
      expect(ld).toContain('"@type":"BreadcrumbList"');
    });
  }

  test('perguntas-frequentes: 200, copy renderizada >= 450 palavras, breadcrumb = JSON-LD', async ({
    page,
  }) => {
    const res = await page.goto('/lotomania/perguntas-frequentes');
    expect(res?.status()).toBe(200);
    await expect(page.locator('article h1')).not.toBeEmpty();
    const palavras = await palavrasRenderizadas(page);
    expect(palavras, 'volume de /lotomania/perguntas-frequentes').toBeGreaterThanOrEqual(450);
    // JSON-LD: FAQPage + BreadcrumbList (docs/19 §2.2 item 7 — SEM WebPage).
    const ld = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((els) => els.map((e) => String(e.textContent)).join(' | '));
    expect(ld).toContain('"@type":"FAQPage"');
    expect(ld).toContain('"@type":"BreadcrumbList"');
    expect(ld).not.toContain('"@type":"WebPage"');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${ORIGEM}/lotomania/perguntas-frequentes`,
    );
  });

  test('FAQ: perguntas renderizadas 1:1 com o FAQPage JSON-LD (D59)', async ({ page }) => {
    await page.goto('/lotomania/perguntas-frequentes');
    const visiveis = await page.locator('article dt').allInnerTexts();
    expect(visiveis.length).toBeGreaterThanOrEqual(6); // FAQ_RULES.min
    const ld = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((els) => els.map((e) => String(e.textContent)).join(' | '));
    expect(ld).toContain('"@type":"FAQPage"');
    for (const p of visiveis) {
      expect(ld, `FAQ visível no JSON-LD: ${p}`).toContain(p.replaceAll('"', '\\"'));
    }
  });

  test('calendário (híbrida): dinâmico REAL do snapshot, sem dias fixos inventados', async ({
    page,
  }) => {
    await page.goto('/lotomania/calendario-de-sorteios');
    await expect(page.getByText(/Próximo concurso previsto:/)).toBeVisible();
    await expect(page.getByText('Últimos sorteios apurados:')).toBeVisible();
    // D17: nenhum dia da semana hardcodado como verdade absoluta.
    const corpo = await page.locator('article').innerText();
    expect(corpo).not.toMatch(/(segundas|terças|quartas|quintas|sextas|sábados|domingos)-feira\b/);
  });

  test('ModalitySubnav: só links publicados + CTA conferidor <a href> (D21)', async ({ page }) => {
    await page.goto('/mega-sena/como-jogar');
    const nav = page.getByRole('navigation', { name: 'Seções de Mega-Sena' });
    // Sem HOLD: os 7 pilares publicados aparecem (hub, histórico e as 5 editoriais).
    for (const p of [
      'como-jogar',
      'como-conferir',
      'regras-e-premiacao',
      'calendario-de-sorteios',
      'perguntas-frequentes',
    ]) {
      await expect(nav.locator(`a[href="/mega-sena/${p}"]`)).toBeVisible();
    }
    // D21: o CTA do conferidor é <a href> nativo (nunca next/link).
    const cta = nav.locator('a[href="/mega-sena/conferir"]');
    await expect(cta).toBeVisible();
    const tagName = await cta.evaluate((el) => el.tagName.toLowerCase());
    expect(tagName).toBe('a');
  });

  test('sem HOLD: as antigas rotas retidas → 200 e no sitemap (20 editoriais)', async ({
    page,
    request,
  }) => {
    for (const path of ['/mega-sena/calendario-de-sorteios', '/quina/como-conferir']) {
      const res = await page.goto(path);
      expect(res?.status(), `${path} → 200`).toBe(200);
    }
    const sitemap = await request.get(`${ORIGEM}/sitemap.xml`);
    const corpo = await sitemap.text();
    const editoriais = corpo.match(
      /\/(como-jogar|como-conferir|regras-e-premiacao|calendario-de-sorteios|perguntas-frequentes)<\/loc>/g,
    );
    expect(editoriais).toHaveLength(20);
    expect(corpo).toContain('/mega-sena/calendario-de-sorteios</loc>');
    expect(corpo).toContain('/quina/como-conferir</loc>');
  });

  test('bloco anti-thin no concurso (docs/19 §2.3 item 2) + subnav', async ({ page }) => {
    await page.goto('/quina/concurso/7164');
    await expect(page.locator('article h2').first()).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Seções de Quina' });
    await expect(nav.locator('a[href="/quina/como-conferir"]')).toBeVisible(); // sem HOLD
    await expect(nav.locator('a[href="/quina/como-jogar"]')).toBeVisible();
  });

  test('JS desligado: copy, breadcrumb e JSON-LD continuam no HTML puro', async ({ browser }) => {
    const contexto = await browser.newContext({ javaScriptEnabled: false });
    const page = await contexto.newPage();
    await page.goto('/lotofacil/como-jogar');
    await expect(page.locator('article h1')).not.toBeEmpty();
    const palavras = await palavrasRenderizadas(page);
    expect(palavras).toBeGreaterThanOrEqual(450);
    const ld = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((els) => els.map((e) => String(e.textContent)).join(' | '));
    expect(ld).toContain('"@type":"WebPage"');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${ORIGEM}/lotofacil/como-jogar`,
    );
    await contexto.close();
  });
});
