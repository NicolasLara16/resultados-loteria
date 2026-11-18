import { expect, test, type Page } from '@playwright/test';

import {
  BreadcrumbListNodeSchema,
  ItemListNodeSchema,
  OrganizationNodeSchema,
  WebPageNodeSchema,
  WebSiteNodeSchema,
} from '../../src/lib/seo/jsonld';

/**
 * E2E de SEO (docs/18 §3.1; etapa D) contra o servidor padrão da suíte, que
 * roda com `SITE_URL=http://127.0.0.1:3000` (loopback — D62; definido no
 * playwright.config pelo adm-eng e herdado pelo build):
 *
 * - canonical ABSOLUTA (nunca Host header);
 * - JSON-LD válido pelos schemas Zod dos builders (D59: SEM Event/Dataset);
 * - trilha VISÍVEL = itens do BreadcrumbList (§1.6);
 * - histórico p.1 indexável + ItemList com os concursos reais;
 * - "Atualizado em" do STATUS no HTML cacheado (docs/18 §7.4);
 * - sitemap com os concursos reais e SEM /historico/pagina/ (D57);
 * - conferir SEM dado de aposta no metadata (P1/D21).
 */

const ORIGEM = 'http://127.0.0.1:3000';

async function nosJsonLd(page: Page): Promise<unknown[]> {
  return page
    .locator('script[type="application/ld+json"]')
    .evaluateAll((els) =>
      els.map((e) => JSON.parse(String(e.textContent) || 'null') as unknown).filter(Boolean),
    );
}

test.describe('SEO — canonical, JSON-LD Zod, robots, sitemap (docs/18 §3.1)', () => {
  test('home: canonical absoluta + JSON-LD WebSite e Organization (Zod)', async ({ page }) => {
    await page.goto('/');
    // metadataBase resolve '/' para a origem (sem barra final).
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', ORIGEM);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      'content',
      'Portal de Loterias',
    );
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image',
    );
    const nos = await nosJsonLd(page);
    expect(nos.some((n) => WebSiteNodeSchema.safeParse(n).success)).toBe(true);
    expect(nos.some((n) => OrganizationNodeSchema.safeParse(n).success)).toBe(true);
    // D59: nenhum Event/Dataset em hipótese alguma.
    expect(JSON.stringify(nos)).not.toContain('"@type":"Event"');
  });

  test('hub: canonical, CollectionPage (Zod) com dezenas REAIS e carimbo do status', async ({
    page,
  }) => {
    await page.goto('/mega-sena');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${ORIGEM}/mega-sena`,
    );
    // hubMetadata: title/description do ÚLTIMO concurso REAL (3084).
    await expect(page).toHaveTitle(/Resultado da Mega-Sena hoje — concurso 3084/);
    const nos = await nosJsonLd(page);
    const collection = nos.find((n) => WebPageNodeSchema.safeParse(n).success);
    expect(collection, 'CollectionPage presente').toBeTruthy();
    const parsed = WebPageNodeSchema.parse(collection);
    expect(parsed['@type']).toBe('CollectionPage');
    expect(parsed.url).toBe(`${ORIGEM}/mega-sena`);
    // Dezenas REAIS do 3084 no description (S1–S3; nada inventado).
    expect(parsed.description).toContain('06 14 22 30 31 37');
    // docs/18 §7.4: carimbo do snapshot/status no HTML cacheado.
    await expect(
      page.locator('p[role="status"]', { hasText: 'Atualizado em' }).first(),
    ).toContainText('Atualizado em 12/11/2026 às 13:15');
  });

  test('concurso: WebPage + BreadcrumbList (Zod), trilha VISÍVEL = JSON-LD, sem Event', async ({
    page,
  }) => {
    await page.goto('/mega-sena/concurso/3084');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${ORIGEM}/mega-sena/concurso/3084`,
    );
    const nos = await nosJsonLd(page);
    const pagina = nos.find((n) => WebPageNodeSchema.safeParse(n).success);
    expect(pagina, 'WebPage presente').toBeTruthy();
    expect(WebPageNodeSchema.parse(pagina).url).toBe(`${ORIGEM}/mega-sena/concurso/3084`);
    const trilha = nos.find((n) => BreadcrumbListNodeSchema.safeParse(n).success);
    expect(trilha, 'BreadcrumbList presente').toBeTruthy();
    const itens = BreadcrumbListNodeSchema.parse(trilha).itemListElement;
    expect(itens.map((i) => i.name)).toEqual(['Início', 'Mega-Sena', 'Concurso 3084']);
    expect(itens.map((i) => i.item)).toEqual([
      `${ORIGEM}/`,
      `${ORIGEM}/mega-sena`,
      `${ORIGEM}/mega-sena/concurso/3084`,
    ]);
    // Mesmos itens na trilha visível (docs/18 §1.6).
    const textos = await page.locator('nav[aria-label="Trilha de navegação"]').innerText();
    expect(textos).toContain('Início');
    expect(textos).toContain('Mega-Sena');
    expect(textos).toContain('Concurso 3084');
    // D59: o Event NÃO existe mais.
    expect(JSON.stringify(nos)).not.toContain('"@type":"Event"');
  });

  test('concurso indexável: SEM meta robots noindex (ok/completo)', async ({ page }) => {
    await page.goto('/mega-sena/concurso/3084');
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  });

  test('historico p.1: indexável, ItemList (Zod) com o concurso real; breadcrumb = trilha', async ({
    page,
  }) => {
    await page.goto('/mega-sena/historico');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${ORIGEM}/mega-sena/historico`,
    );
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    const nos = await nosJsonLd(page);
    const lista = nos.find((n) => ItemListNodeSchema.safeParse(n).success);
    expect(lista, 'ItemList presente').toBeTruthy();
    const itens = ItemListNodeSchema.parse(lista).itemListElement;
    expect(itens[0]?.name).toContain('3084');
    expect(itens[0]?.url).toBe(`${ORIGEM}/mega-sena/concurso/3084`);
    expect(itens.some((i) => i.name.includes('3080'))).toBe(true);
    const trilha = nos.find((n) => BreadcrumbListNodeSchema.safeParse(n).success);
    expect(trilha).toBeTruthy();
    expect(BreadcrumbListNodeSchema.parse(trilha).itemListElement.map((i) => i.name)).toEqual([
      'Início',
      'Mega-Sena',
      'Histórico',
    ]);
  });

  test('conferir: canonical absoluta e metadata SEM dado de aposta (P1/D21)', async ({ page }) => {
    await page.goto('/mega-sena/conferir');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${ORIGEM}/mega-sena/conferir`,
    );
    await expect(page).toHaveTitle(/Conferir apostas da Mega-Sena/);
    // P1: nenhuma aposta do usuário existe no servidor — o <head> nunca a
    // mencionaria; a conferência continua 100% no navegador.
    const head = await page.locator('head').innerHTML();
    expect(head).not.toContain('Aposta do usuário');
    expect(head).not.toContain('meus números');
  });

  test('sitemap: concursos reais presentes e /historico/pagina/ FORA (D57)', async ({
    request,
  }) => {
    // XML bruto via request API (o Chromium embala sitemap.xml no XML viewer).
    const resposta = await request.get(`${ORIGEM}/sitemap.xml`);
    expect(resposta.status()).toBe(200);
    const corpo = await resposta.text();
    expect(corpo).toContain(`${ORIGEM}/mega-sena</loc>`);
    expect(corpo).toContain(`${ORIGEM}/mega-sena/concurso/3084</loc>`);
    expect(corpo).toContain(`${ORIGEM}/lotomania/concurso/2997</loc>`);
    expect(corpo).not.toContain('/historico/pagina/');
  });

  test('JS desligado: canonical, JSON-LD e carimbo continuam no HTML puro', async ({ browser }) => {
    const contexto = await browser.newContext({ javaScriptEnabled: false });
    const page = await contexto.newPage();
    await page.goto('/mega-sena');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${ORIGEM}/mega-sena`,
    );
    expect((await nosJsonLd(page)).length).toBeGreaterThan(0);
    // O carimbo vem do SSR (sem hidratação, o HTML puro já o tem). No fluxo
    // RSC o texto e a data ficam em nós separados: afirma-se cada parte.
    const html = await page.content();
    expect(html).toContain('Atualizado em');
    expect(html).toContain('12/11/2026 às 13:15');
    await contexto.close();
  });
});
