import { expect, test } from '@playwright/test';

/**
 * Fase 05 onda 2 (docs/32): páginas legais/institucionais COM conteúdo
 * factual — o inventário de lançamento exigiu preencher as 4 páginas que
 * estavam "Em construção". Rotas tocadas: /sobre, /politica-de-privacidade,
 * /termos-de-uso, /contato. Curto: 1 teste por rota + 1 de rodapé/terceiros.
 */

const ROTAS = [
  {
    rota: '/sobre',
    h1: 'Sobre',
    frase: 'Fonte oficial',
  },
  {
    rota: '/politica-de-privacidade',
    h1: 'Política de Privacidade',
    frase: 'inteiramente no seu navegador',
  },
  {
    rota: '/termos-de-uso',
    h1: 'Termos de Uso',
    frase: 'vedadas a menores de 18 anos',
  },
  {
    rota: '/contato',
    h1: 'Contato',
    frase: 'não há formulário',
  },
] as const;

test.describe.configure({ mode: 'serial' });

test.describe('institucionais com conteúdo (docs/32)', () => {
  for (const { rota, h1, frase } of ROTAS) {
    test(`${rota}: 200, h1, conteúdo mínimo, canonical absoluta e +18 no rodapé`, async ({
      page,
    }) => {
      const res = await page.goto(rota);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1);
      await expect(page.locator('main')).toContainText(frase);

      // Anti-thin: a página tem conteúdo real (não é mais "Em construção").
      const texto = (await page.locator('main').innerText()).trim();
      expect(texto.length, `volume de texto em ${rota}`).toBeGreaterThan(600);
      expect(texto).not.toContain('Em construção');

      // Canonical ABSOLUTA a partir de SITE_URL (D62) — nunca do Host.
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      expect(canonical?.startsWith('http://127.0.0.1:3000'), `canonical em ${rota}`).toBe(true);

      // Rodapé: não vínculo com a CAIXA + aviso +18 (em todas as páginas).
      const rodape = await page.locator('footer').innerText();
      expect(rodape).toContain('sem vínculo com a CAIXA');
      expect(rodape).toContain('menores de 18 anos');
    });
  }

  test('institucionais: nenhum terceiro e sem script de anúncio (D21/D66)', async ({ page }) => {
    const hosts = new Set<string>();
    page.on('request', (req) => {
      const host = new URL(req.url()).hostname;
      if (host !== '127.0.0.1') hosts.add(host);
    });
    await page.goto('/politica-de-privacidade');
    const html = await page.content();
    expect(html).not.toMatch(/adsbygoogle|googlesyndication|doubleclick|analytics/i);
    expect([...hosts]).toEqual([]);
  });
});
