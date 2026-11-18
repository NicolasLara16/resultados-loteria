import type { MetadataRoute } from 'next';

import { siteUrl } from '@/lib/site-url';

/**
 * robots (docs/00 D2; docs/18 §1.4, D62): páginas abertas — o conferidor é
 * INDEXÁVEL ("conferir mega-sena" é intenção de busca forte e o conteúdo SSR
 * não contém apostas). `/api/` fica fora (JSON não é conteúdo de busca).
 * Sitemap sempre ABSOLUTO a partir de `SITE_URL` (nunca do Host); sem
 * domínio (dev/E2E sem SITE_URL) a linha é omitida em vez de sair relativa.
 */
export default function robots(): MetadataRoute.Robots {
  const BASE_URL = siteUrl();
  return {
    rules: { userAgent: '*', allow: '/', disallow: '/api/' },
    ...(BASE_URL ? { sitemap: `${BASE_URL}/sitemap.xml` } : {}),
  };
}
