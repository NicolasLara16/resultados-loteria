import { expect, test } from '@playwright/test';

/**
 * E2E dos anúncios (Etapa 5A; docs/19 §4.1/§8.2, D66/D21). DOIS MOMENTOS:
 *
 * A. BUILD PADRÃO (sem ADS_DEBUG_LAYOUT): o HTML das rotas informativas NÃO
 *    contém nenhum nó de anúncio (`data-ad-`) nem requisição a terceiros —
 *    o esqueleto é `null` (0 nós, 0 bytes de JS). Roda no gate completo.
 *
 * B. BUILD COM `ADS_DEBUG_LAYOUT=1` (modo debugLayoutPreview, restrito a
 *    ambiente de teste; executado por `ADS_DEBUG_E2E=1`): o hub renderiza as
 *    reservas pontilhadas com geometria EXATA, `contain: layout size`,
 *    CLS <= 0,001 (LayoutObserver) e 0 violações axe — sem script de
 *    terceiros (D21). No modo B os testes do momento A são pulados (o HTML
 *    de debug, por construção, contém `data-ad-debug`).
 *
 * Por que dois builds: o modo debug é lido em `process.env` no servidor e o
 * hub é ISR — o HTML pré-renderizado no build leva a env do build. Dois
 * runs com builds distintos evitam contaminar o cache ISR compartilhado
 * (um único servidor não pode servir os dois mundos).
 */

const MODO_DEBUG = process.env.ADS_DEBUG_E2E === '1';

test.describe.configure({ mode: 'serial' });

test.describe('anúncios inativos (D66): zero nós e zero terceiros no build padrão', () => {
  test.skip(MODO_DEBUG, 'momento B: o build de debug contém data-ad-debug por construção');

  const ROTAS = [
    '/',
    '/mega-sena',
    '/mega-sena/concurso/3084',
    '/mega-sena/historico',
    '/mega-sena/como-jogar',
    '/lotomania/perguntas-frequentes',
    '/mega-sena/conferir',
  ] as const;

  for (const rota of ROTAS) {
    test(`sem nenhum nó de anúncio em ${rota} (D66/D21)`, async ({ page }) => {
      const hosts = new Set<string>();
      page.on('request', (req) => {
        const host = new URL(req.url()).hostname;
        if (host !== '127.0.0.1') hosts.add(host);
      });
      const res = await page.goto(rota);
      expect(res?.status()).toBe(200);
      const html = await page.content();
      // Zero nós de anúncio (AdSlot/AdCarousel são null com adsEnabled=false).
      expect(html).not.toContain('data-ad-slot');
      expect(html).not.toContain('data-ad-debug');
      expect(html).not.toContain('data-ad-carousel');
      // Zero script de anúncio/terceiro (D21).
      expect(html).not.toMatch(/adsbygoogle|googlesyndication|doubleclick|securepubads/i);
      expect([...hosts]).toEqual([]);
    });
  }
});

test.describe('debugLayoutPreview (build ADS_DEBUG_LAYOUT=1): CLS <= 0,001 e a11y', () => {
  test.skip(!MODO_DEBUG, 'momento B: só roda com ADS_DEBUG_E2E=1 (build de debug)');

  test('reservas pontilhadas com geometria EXATA e contain: layout size', async ({
    page,
  }, testInfo) => {
    await page.goto('/mega-sena');
    const alvos: Array<[string, number, number]> = [['top-carousel-1', 320, 100]];
    // As laterais (160px) ficam atrás de `hidden xl:block`: geometria só no desktop.
    if (testInfo.project.name === 'desktop-chrome') {
      alvos.push(['left-rail-1', 160, 600], ['right-rail-1', 160, 300]);
    }
    for (const [id, w, h] of alvos) {
      const seletor = `[data-ad-debug="${id}"]`;
      const caixa = page.locator(seletor);
      await expect(caixa).toBeAttached();
      const caixaStyle = await caixa.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return { w: Math.round(r.width), h: Math.round(r.height), contain: cs.contain };
      });
      expect(caixaStyle.w, `largura de ${seletor}`).toBe(w);
      expect(caixaStyle.h, `altura de ${seletor}`).toBe(h);
      expect(caixaStyle.contain).toContain('layout');
      expect(caixaStyle.contain).toContain('size');
    }
  });

  test('CLS <= 0,001 medido com LayoutObserver no hub de debug (§4.2)', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __cls: number }).__cls = 0;
      interface Shift {
        hadRecentInput: boolean;
        value: number;
      }
      new PerformanceObserver((lista) => {
        for (const entrada of lista.getEntries()) {
          const { hadRecentInput, value } = entrada as unknown as Shift;
          if (!hadRecentInput) {
            (window as unknown as { __cls: number }).__cls += value;
          }
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.goto('/mega-sena', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000); // escoamento de shifts tardios
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    // docs/19 §4.2: CLS = 0 (<= 0,001) nos slots AdSlot/AdCarousel.
    expect(cls, 'CLS acumulado do hub em modo debug').toBeLessThanOrEqual(0.001);
  });

  test('debug: reservas decorativas (aria-hidden) e zero violações axe', async ({ page }) => {
    const AxeBuilder = (await import('@axe-core/playwright')).default;
    await page.goto('/mega-sena');
    // As reservas são DECORATIVAS: aria-hidden, fora do leitor de tela.
    for (const id of ['top-carousel-1', 'left-rail-1', 'right-rail-1']) {
      const caixa = page.locator(`[data-ad-debug="${id}"]`);
      await expect(caixa).toHaveAttribute('aria-hidden', 'true');
      await expect(caixa).toHaveAttribute('role', 'presentation');
    }
    const resultados = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const violacoes = resultados.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    );
    expect(violacoes, 'axe no hub em modo debug').toEqual([]);
  });

  test('D21: nenhum script de terceiro no modo debug (hosts locais apenas)', async ({ page }) => {
    const hosts = new Set<string>();
    page.on('request', (req) => {
      const host = new URL(req.url()).hostname;
      if (host !== '127.0.0.1') hosts.add(host);
    });
    await page.goto('/mega-sena');
    const html = await page.content();
    expect(html).not.toMatch(/adsbygoogle|googlesyndication|doubleclick|securepubads/i);
    expect(html).not.toContain('<script src="http');
    expect([...hosts]).toEqual([]);
  });
});
