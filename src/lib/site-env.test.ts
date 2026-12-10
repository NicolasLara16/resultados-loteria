import { describe, expect, it } from 'vitest';

import {
  isStagingEnv,
  rotaDeIndexacaoEmStaging,
  robotsTxtStaging,
  STAGING_ROBOTS_HEADER,
  STAGING_ROBOTS_HEADER_VALUE,
} from './site-env';

/**
 * Fase 05 E2 (docs/21 §10): modo de homologação por RUNTIME (`SITE_ENV`).
 * O MESMO build atende produção e homologação — o modo é decidido só no
 * proxy/headers (páginas estáticas/ISR são geradas no build e nele nada de
 * indexação pode variar).
 */
describe('isStagingEnv (SITE_ENV)', () => {
  it('ausente → produção (comportamento atual)', () => {
    expect(isStagingEnv({})).toBe(false);
  });

  it.each(['production', 'staging ', 'STAGING', 'homologacao', ''])(
    '%s → produção (só o literal "staging" ativa)',
    (valor) => {
      expect(isStagingEnv({ SITE_ENV: valor })).toBe(false);
    },
  );

  it('staging → homologação', () => {
    expect(isStagingEnv({ SITE_ENV: 'staging' })).toBe(true);
  });
});

describe('rotaDeIndexacaoEmStaging (normalização conservadora)', () => {
  it.each([
    ['/robots.txt', 'robots'],
    ['/robots.txt/', 'robots'],
    ['/ROBOTS.TXT', 'robots'],
    ['/sitemap.xml', 'sitemap'],
    ['/SITEMAP.xml/', 'sitemap'],
  ])('%s → %s', (pathname, esperado) => {
    expect(rotaDeIndexacaoEmStaging(pathname)).toBe(esperado);
  });

  it.each([
    '/',
    '/sitemap.xml.bak',
    '/api/sitemap.xml',
    '/mega-sena',
    '/sitemap2.xml',
    '//sitemap.xml',
  ])('%s → null (segue fluxo normal)', (pathname) => {
    expect(rotaDeIndexacaoEmStaging(pathname)).toBeNull();
  });
});

describe('robotsTxtStaging', () => {
  it('bloqueia tudo e NUNCA menciona sitemap', () => {
    const corpo = robotsTxtStaging();
    expect(corpo).toContain('User-agent: *');
    expect(corpo).toContain('Disallow: /');
    expect(corpo).not.toContain('Sitemap');
    expect(corpo).not.toContain('Allow');
  });

  it('cabeçalho X-Robots-Tag: noindex, nofollow, noarchive', () => {
    expect(STAGING_ROBOTS_HEADER).toBe('X-Robots-Tag');
    expect(STAGING_ROBOTS_HEADER_VALUE).toBe('noindex, nofollow, noarchive');
  });
});
