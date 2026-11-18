/**
 * Contrato de `src/lib/seo/site.ts` (D62, docs/18 §1.1/§3.4): fonte ÚNICA
 * de URL absoluta — delega a `src/lib/site-url.ts` (etapa A do adm-eng;
 * sem duplicação). Produção exige `https://` (só loopback aceita http:).
 */

import { describe, expect, it } from 'vitest';

import { SITE_NAME, absoluteUrl, assertSiteUrlForProduction, getSiteUrl } from '../site';

describe('getSiteUrl — SITE_URL validada (fonte única, D62; etapa A)', () => {
  it('ausente/vazio → "" (dev/E2E: URLs relativas)', () => {
    expect(getSiteUrl({})).toBe('');
    expect(getSiteUrl({ SITE_URL: '' })).toBe('');
  });

  it('aceita https (trim incluso) e devolve a ORIGEM, sem barra final', () => {
    expect(getSiteUrl({ SITE_URL: ' https://portal.example/ ' })).toBe('https://portal.example');
  });

  it('SITE_URL inválida (com caminho/credenciais/http externo) → "" (regra da etapa A)', () => {
    expect(getSiteUrl({ SITE_URL: 'https://portal.example///' })).toBe('');
    expect(getSiteUrl({ SITE_URL: 'https://user:senha@portal.example' })).toBe('');
    expect(getSiteUrl({ SITE_URL: 'http://portal.example' })).toBe('');
    expect(getSiteUrl({ SITE_URL: 'https://portal.example/sub' })).toBe('');
  });

  it('http: só em loopback (E2E/Lighthouse locais)', () => {
    expect(getSiteUrl({ SITE_URL: 'http://127.0.0.1:3000' })).toBe('http://127.0.0.1:3000');
  });
});

describe('absoluteUrl — canonical/sitemap/OG absolutos', () => {
  it('com SITE_URL → absoluto, SEM barra dupla', () => {
    expect(absoluteUrl('/mega-sena', 'https://portal.example')).toBe(
      'https://portal.example/mega-sena',
    );
    expect(absoluteUrl('/mega-sena/concurso/3084', 'https://portal.example')).toBe(
      'https://portal.example/mega-sena/concurso/3084',
    );
  });

  it('sem SITE_URL (dev/E2E) → path relativo (igual ao sitemap atual)', () => {
    expect(absoluteUrl('/mega-sena', '')).toBe('/mega-sena');
  });

  it('path sem "/" inicial → RangeError (bug de quem chama)', () => {
    expect(() => absoluteUrl('mega-sena', 'https://portal.example')).toThrow(RangeError);
  });
});

describe('assertSiteUrlForProduction — reexportado da etapa A (D62)', () => {
  it('produção SEM SITE_URL → Error claro', () => {
    expect(() => assertSiteUrlForProduction({ NODE_ENV: 'production' })).toThrow(/SITE_URL/);
  });

  it('produção com http:// externo → Error (só https; loopback é exceção da A)', () => {
    expect(() =>
      assertSiteUrlForProduction({ NODE_ENV: 'production', SITE_URL: 'http://portal.example' }),
    ).toThrow(/https:/);
  });

  it('produção com https:// → ok; fora de produção, ausente é aceito', () => {
    expect(() =>
      assertSiteUrlForProduction({ NODE_ENV: 'production', SITE_URL: 'https://portal.example' }),
    ).not.toThrow();
    expect(() => assertSiteUrlForProduction({ NODE_ENV: 'test' })).not.toThrow();
  });
});

describe('identidade do site (única fonte para OG/JSON-LD)', () => {
  it('SITE_NAME fixo e neutro (sem marca da CAIXA)', () => {
    expect(SITE_NAME).toBe('Portal de Loterias');
  });
});
