import { expect, test } from '@playwright/test';

import { listEnabled } from '../../src/lotteries/core/registry';

/**
 * Etapa F (docs/18 §1.7/§3.4/§4 linha 10, D60): `opengraph-image` por
 * modalidade — 1200×630 via next/og, < 100 KB, SEM marca da CAIXA,
 * parametrizado por `listEnabled()`, herdada por concurso/histórico/editoriais
 * (nada por concurso) e fora dela → 404. Servidor padrão com SITE_URL de
 * loopback (D62).
 */

const ORIGEM = 'http://127.0.0.1:3000';
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test.describe('opengraph-image por modalidade (Etapa F, D60)', () => {
  test('todas as modalidades de listEnabled(): 200, PNG 1200×630, < 100 KB e distintas', async ({
    page,
    request,
  }) => {
    const habilitadas = listEnabled();
    expect(habilitadas.length).toBeGreaterThan(0);
    const assinaturas = new Set<string>();

    for (const mod of habilitadas) {
      await page.goto(`/${mod.slug}`);
      await expect(page.locator('meta[property="og:image"]'), mod.slug).toHaveCount(1);
      const ogUrl = await page.locator('meta[property="og:image"]').getAttribute('content');
      expect(ogUrl, mod.slug).toMatch(new RegExp(`^${ORIGEM}/${mod.slug}/opengraph-image`));

      const res = await request.get(ogUrl!);
      expect(res.status(), mod.slug).toBe(200);
      expect(res.headers()['content-type'], mod.slug).toBe('image/png');
      expect(res.headers()['x-content-type-options'], mod.slug).toBe('nosniff');

      const corpo = await res.body();
      // docs/18 §4 linha 10: < 100 KB.
      expect(corpo.length, `${mod.slug}: tamanho OG (${corpo.length} B)`).toBeLessThan(100 * 1024);
      expect(corpo.length, mod.slug).toBeGreaterThan(1000);
      expect(corpo.subarray(0, 8).equals(PNG_MAGIC), `${mod.slug}: assinatura PNG`).toBe(true);

      // Cabeçalho PNG IHDR: 1200 (0x04B0) × 630 (0x0276) nos bytes 16–23.
      const largura = corpo.readUInt32BE(16);
      const altura = corpo.readUInt32BE(20);
      expect(largura, `${mod.slug}: largura OG`).toBe(1200);
      expect(altura, `${mod.slug}: altura OG`).toBe(630);
      assinaturas.add(corpo.toString('base64'));
    }

    // Cada modalidade gera sua própria imagem (nome e cor distintos).
    expect(assinaturas.size).toBe(habilitadas.length);
  });

  test('fora de listEnabled() ou slug inexistente → 404', async ({ page, request }) => {
    await page.goto('/mega-sena');
    const ogMega = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(ogMega).toBeTruthy();
    const sufixo = new URL(ogMega!).pathname.replace(/^\/mega-sena/, '');

    for (const caminho of [
      `/dupla-sena${sufixo}`,
      '/dupla-sena/opengraph-image',
      `/timemania${sufixo}`,
      `/dia-de-sorte${sufixo}`,
      `/nao-existe${sufixo}`,
    ]) {
      const res = await request.get(`${ORIGEM}${caminho}`);
      expect(res.status(), caminho).toBe(404);
    }
  });

  test('D60: hub, concurso, histórico e editorial herdam a MESMA imagem por modalidade', async ({
    page,
  }) => {
    await page.goto('/mega-sena');
    await expect(page.locator('meta[property="og:image"]')).toHaveCount(1);
    const ogHub = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(ogHub).toMatch(new RegExp(`^${ORIGEM}/mega-sena/opengraph-image`));
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute(
      'content',
      '1200',
    );
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute(
      'content',
      '630',
    );
    await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute(
      'content',
      'image/png',
    );

    for (const rotaFilha of [
      '/mega-sena/concurso/3084',
      '/mega-sena/historico',
      '/mega-sena/como-jogar',
      '/mega-sena/regras-e-premiacao',
      '/mega-sena/perguntas-frequentes',
    ]) {
      await page.goto(rotaFilha);
      await expect(page.locator('meta[property="og:image"]'), rotaFilha).toHaveCount(1);
      const ogFilha = await page.locator('meta[property="og:image"]').getAttribute('content');
      expect(ogFilha, rotaFilha).toBe(ogHub);
    }
  });
});
