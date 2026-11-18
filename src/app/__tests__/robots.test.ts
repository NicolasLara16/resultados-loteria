/**
 * robots (docs/18 §1.4, D62): tudo aberto exceto `/api/`; sitemap absoluto
 * só a partir de `SITE_URL` (nunca relativo, nunca do Host).
 */
import { afterEach, describe, expect, it } from 'vitest';

import robots from '../robots';

const saved = process.env.SITE_URL;

afterEach(() => {
  if (saved === undefined) {
    delete process.env.SITE_URL;
  } else {
    process.env.SITE_URL = saved;
  }
});

describe('robots', () => {
  it('libera o site, bloqueia /api/ e aponta o sitemap ABSOLUTO com SITE_URL', () => {
    process.env.SITE_URL = 'https://loterias.example.com/';
    const r = robots();
    expect(r.rules).toEqual({ userAgent: '*', allow: '/', disallow: '/api/' });
    expect(r.sitemap).toBe('https://loterias.example.com/sitemap.xml');
  });

  it('sem SITE_URL (dev/E2E) omite o sitemap em vez de emitir URL relativa', () => {
    delete process.env.SITE_URL;
    expect(robots().sitemap).toBeUndefined();
  });

  it('SITE_URL inválida (http público) é ignorada: nada de sitemap inseguro', () => {
    process.env.SITE_URL = 'http://evil.example';
    expect(robots().sitemap).toBeUndefined();
  });
});
