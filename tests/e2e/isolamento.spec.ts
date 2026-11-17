import { expect, type Page, test } from '@playwright/test';

/**
 * SPIKE de isolamento D21 (docs/00 D21, docs/05 C0): toda entrada no
 * conferidor — por CTA, menu, URL direta, voltar/avançar — gera DOCUMENTO
 * NOVO (navegação de documento completo), e a resposta final traz CSP
 * enforced com nonce válido.
 */

const MARKER_PROP = '__isolamentoC0';

/**
 * MV2-01 (docs/19 §6.4): em < 768px o menu "Loterias" é um <details> nativo
 * — os links só ficam visíveis após abrir o summary (no >= 768px a barra é
 * horizontal e o summary está oculto: nada a fazer).
 */
async function abrirMenuLoterias(page: Page): Promise<void> {
  const summary = page.locator('nav[aria-label="Navegação principal"] details > summary');
  if ((await summary.count()) > 0 && (await summary.isVisible())) {
    await summary.click();
  }
}

/** Marca o documento atual na memória do JS; sobrevive a transições SPA. */
async function marcarDocumento(page: Page) {
  await page.evaluate((m) => {
    (window as unknown as Record<string, string>)[m] = 'marcado';
  }, MARKER_PROP);
}

/** Um documento novo nunca carrega o marcador da sessão anterior. */
async function expectDocumentoNovo(page: Page, url: string) {
  const semMarcador = await page.evaluate(
    (p) => (window as unknown as Record<string, unknown>)[p] === undefined,
    MARKER_PROP,
  );
  expect(semMarcador).toBe(true);
  await expect(page).toHaveURL(url);
  // Navegação de documento completo tem entry de performance do tipo navigate.
  const tipo = await page.evaluate(
    () => performance.getEntriesByType('navigation')[0]?.toJSON()['type'],
  );
  expect(tipo).toBe('navigate');
}

test.describe('Isolamento D21: conferidor sempre em documento novo', () => {
  const ROTAS: readonly { destino: string; menu: string | null }[] = [
    { destino: '/conferir', menu: null },
    { destino: '/mega-sena/conferir', menu: 'Mega-Sena' },
    { destino: '/quina/conferir', menu: 'Quina' },
    { destino: '/lotofacil/conferir', menu: 'Lotofácil' },
    { destino: '/lotomania/conferir', menu: 'Lotomania' },
  ];
  for (const { destino, menu } of ROTAS) {
    test(`entrada por CTA na home → ${destino} (documento novo)`, async ({ page }) => {
      await page.goto('/');
      await marcarDocumento(page);
      // CTA da home: <a href> nativo, selecionado pelo href (a home agora
      // tem um CTA por modalidade habilitada, gerado por listEnabled()).
      const cta = page.locator(`main a[href="${destino}"]`).first();
      await Promise.all([page.waitForURL(destino), cta.click()]);
      await expectDocumentoNovo(page, `http://127.0.0.1:3000${destino}`);
    });

    test(`entrada pelo menu do header → ${destino} (documento novo)`, async ({ page }) => {
      await page.goto('/');
      await marcarDocumento(page);
      const nav = page.locator('nav[aria-label="Navegação principal"]');
      await abrirMenuLoterias(page); // MV2-01: <details> "Loterias" no mobile
      if (menu !== null) {
        // O menu leva à hub informativa; dali o CTA cruza para o conferidor.
        // :visible desambigua o link do menu <details> (mobile) do link da
        // barra horizontal (desktop) — dois <a> no mesmo nav (MV2-01).
        await Promise.all([
          page.waitForURL(`/${destino.split('/')[1]}`),
          nav.locator('a:visible', { hasText: menu }).click(),
        ]);
        await marcarDocumento(page);
        const cta = page.locator('main a', { hasText: 'Conferir apostas da' }).first();
        await Promise.all([page.waitForURL(destino), cta.click()]);
      } else {
        await Promise.all([
          page.waitForURL(destino),
          // "Conferir" casa o CTA da barra mobile (curto, MV2-01) e o da
          // desktop ("Conferir apostas"); :visible fica com o da classe.
          nav.locator('a:visible', { hasText: 'Conferir' }).click(),
        ]);
      }
      await expectDocumentoNovo(page, `http://127.0.0.1:3000${destino}`);
    });

    test(`URL direta → ${destino} carrega documento com CSP enforced + nonce`, async ({ page }) => {
      const response = await page.goto(destino);
      expect(response?.status()).toBe(200);
      const headers = response?.headers() ?? {};
      const csp = headers['content-security-policy'] ?? '';
      expect(csp).toContain("'nonce-");
      expect(csp).toContain('strict-dynamic');
      expect(csp).toContain("default-src 'self'");
      expect(headers['cache-control']).toBe('no-store');
      // O HTML SERVIDO (resposta bruta) aplica o nonce do header em scripts/links.
      // (page.content() mostra o DOM vivo: o Chromium remove nonces após executar.)
      const nonceHeader = csp.match(/'nonce-([A-Za-z0-9+/=]+)'/)?.[1] ?? '';
      expect(nonceHeader).not.toBe('');
      const htmlServido = await response?.text();
      expect(htmlServido).toContain(`nonce="${nonceHeader}"`);
    });

    test(`voltar/avançar em ${destino} recarrega documento (sem bfcache, no-store)`, async ({
      page,
    }) => {
      await page.goto('/');
      await page.goto(destino);
      await marcarDocumento(page);
      await Promise.all([page.waitForURL('http://127.0.0.1:3000/'), page.goBack()]);
      // Voltou: documento novo → o marcador da sessão anterior não existe.
      const marcadorAoVoltar = await page.evaluate(
        (p) => (window as unknown as Record<string, unknown>)[p] === undefined,
        MARKER_PROP,
      );
      expect(marcadorAoVoltar).toBe(true);
      await Promise.all([page.waitForURL(destino), page.goForward()]);
      const marcadorAoAvancar = await page.evaluate(
        (p) => (window as unknown as Record<string, unknown>)[p] === undefined,
        MARKER_PROP,
      );
      expect(marcadorAoAvancar).toBe(true);
    });
  }

  test('navegação informativo → ferramentas → informativo recarrega o informativo', async ({
    page,
  }) => {
    await page.goto('/mega-sena');
    await marcarDocumento(page);
    const cta = page.locator('main a', { hasText: 'Conferir apostas da' }).first();
    await Promise.all([page.waitForURL('/mega-sena/conferir'), cta.click()]);
    // Volta pelo link do header (D21: <a href>, documento completo).
    await abrirMenuLoterias(page); // MV2-01: <details> "Loterias" no mobile
    // :visible desambigua o <a> do menu (mobile) do da barra (desktop).
    const linkVolta = page.locator('nav[aria-label="Navegação principal"] a:visible', {
      hasText: 'Mega-Sena',
    });
    await Promise.all([page.waitForURL('/mega-sena'), linkVolta.click()]);
    const novoDocumento = await page.evaluate(
      (p) => (window as unknown as Record<string, unknown>)[p] === undefined,
      MARKER_PROP,
    );
    expect(novoDocumento).toBe(true);
  });
});

test.describe('Privacidade de rede no conferidor (D3/D21)', () => {
  for (const destino of [
    '/conferir',
    '/mega-sena/conferir',
    '/quina/conferir',
    '/lotofacil/conferir',
    '/lotomania/conferir',
  ]) {
    test(`nenhum terceiro carrega em ${destino}`, async ({ page }) => {
      const hosts = new Set<string>();
      page.on('request', (req) => {
        const url = new URL(req.url());
        if (url.hostname !== '127.0.0.1') hosts.add(url.hostname);
      });
      await page.goto(destino);
      await page
        .waitForFunction(() => !!document.querySelector('next-route-announcer'), undefined, {
          timeout: 30_000,
        })
        .catch(() => {});
      // Tempo de escoamento: qualquer request pendente de terceiro ainda
      // apareceria no listener registrado antes do goto.
      await page.waitForLoadState('load');
      expect([...hosts]).toEqual([]);
    });
  }
});
