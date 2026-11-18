/**
 * `SITE_URL` (docs/00 D62; docs/18 §1.1/§3.4): origem canônica única,
 * obrigatória em produção, http só em loopback, nunca derivada do Host.
 */
import { describe, expect, it } from 'vitest';

import { assertSiteUrlForProduction, metadataBaseUrl, parseSiteUrl, siteUrl } from '../site-url';
import { register } from '../../instrumentation';

describe('parseSiteUrl', () => {
  it('aceita https e normaliza para a origem (sem barra final)', () => {
    expect(parseSiteUrl('https://loterias.example.com/')).toEqual({
      ok: true,
      origin: 'https://loterias.example.com',
    });
    expect(parseSiteUrl(' https://loterias.example.com ')).toEqual({
      ok: true,
      origin: 'https://loterias.example.com',
    });
  });

  it('aceita http SÓ em loopback (E2E/LHCI locais)', () => {
    expect(parseSiteUrl('http://127.0.0.1:3000')).toEqual({
      ok: true,
      origin: 'http://127.0.0.1:3000',
    });
    expect(parseSiteUrl('http://localhost:3000').ok).toBe(true);
    expect(parseSiteUrl('http://loterias.example.com').ok).toBe(false);
  });

  it('recusa ausente, inválida, com caminho/query/fragmento ou credenciais', () => {
    for (const raw of [
      undefined,
      '',
      'nao-e-url',
      'https://loterias.example.com/mega-sena',
      'https://loterias.example.com/?x=1',
      'https://loterias.example.com/#a',
      'https://user:senha@loterias.example.com',
      'ftp://loterias.example.com',
      'javascript:alert(1)',
    ]) {
      expect(parseSiteUrl(raw).ok, String(raw)).toBe(false);
    }
  });
});

describe('siteUrl / metadataBaseUrl', () => {
  it('fora de produção e sem SITE_URL: string vazia e metadataBase indefinido', () => {
    expect(siteUrl({})).toBe('');
    expect(metadataBaseUrl({})).toBeUndefined();
  });

  it('com SITE_URL válida: origem e URL', () => {
    const env = { SITE_URL: 'https://loterias.example.com/' };
    expect(siteUrl(env)).toBe('https://loterias.example.com');
    expect(metadataBaseUrl(env)?.href).toBe('https://loterias.example.com/');
  });

  it('SITE_URL inválida nunca vaza: cai em string vazia', () => {
    expect(siteUrl({ SITE_URL: 'http://evil.example' })).toBe('');
  });
});

describe('guarda de produção (D62)', () => {
  it('produção sem SITE_URL (ou http público) LANÇA; com https passa', () => {
    expect(() => assertSiteUrlForProduction({ NODE_ENV: 'production' })).toThrow(/SITE_URL/);
    expect(() =>
      assertSiteUrlForProduction({ NODE_ENV: 'production', SITE_URL: 'http://dominio.com' }),
    ).toThrow(/https/);
    expect(() =>
      assertSiteUrlForProduction({ NODE_ENV: 'production', SITE_URL: 'https://dominio.com' }),
    ).not.toThrow();
  });

  it('dev/teste sem SITE_URL não lança', () => {
    expect(() => assertSiteUrlForProduction({ NODE_ENV: 'development' })).not.toThrow();
    expect(() => assertSiteUrlForProduction({ NODE_ENV: 'test' })).not.toThrow();
  });

  it('instrumentation.register: pula na fase de build e valida no start', () => {
    const saved = { ...process.env };
    try {
      process.env.NEXT_PHASE = 'phase-production-build';
      Object.assign(process.env, { NODE_ENV: 'production' });
      delete process.env.SITE_URL;
      expect(() => register()).not.toThrow();
      delete process.env.NEXT_PHASE;
      expect(() => register()).toThrow(/SITE_URL/);
      process.env.SITE_URL = 'https://dominio.com';
      expect(() => register()).not.toThrow();
    } finally {
      for (const key of Object.keys(process.env)) {
        if (!(key in saved)) delete process.env[key];
      }
      Object.assign(process.env, saved);
    }
  });
});
