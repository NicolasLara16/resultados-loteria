import type { MetadataRoute } from 'next';

/**
 * robots (docs/00 D2): NADA é bloqueado — o conferidor é INDEXÁVEL
 * ("conferir mega-sena" é intenção de busca forte e o conteúdo SSR não
 * contém apostas). Institucionais sensíveis seguem indexáveis também.
 */
export default function robots(): MetadataRoute.Robots {
  const BASE_URL = process.env.SITE_URL ?? '';
  return {
    rules: { userAgent: '*', allow: '/' },
    // Sem domínio (SITE_URL vazio, ex.: E2E local) a URL do sitemap ficaria
    // relativa e inválida — omitimos em vez de emitir linha quebrada.
    ...(BASE_URL ? { sitemap: `${BASE_URL}/sitemap.xml` } : {}),
  };
}
