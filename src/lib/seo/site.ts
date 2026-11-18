/**
 * FONTE ÚNICA de identidade do site (docs/18 §1.1, D62; etapa B).
 *
 * A URL absoluta vem da etapa A do adm-eng (`src/lib/site-url.ts`):
 * `SITE_URL` validada, NUNCA `Host`/`X-Forwarded-Host`. Este módulo NÃO
 * duplica a regra — só reexpõe o que o SEO precisa e acrescenta a
 * identidade do portal (`SITE_NAME`, locale) e a composição de paths.
 */

import { assertSiteUrlForProduction, siteUrl } from '../site-url';

export { assertSiteUrlForProduction };

export const SITE_NAME = 'Portal de Loterias';

/** Locale das páginas e do JSON-LD (pt-BR; OG usa pt_BR). */
export const SITE_LOCALE = 'pt-BR';

/**
 * `SITE_URL` do ambiente ('' quando ausente/inválida — dev/E2E; em
 * produção o servidor não sobe sem ela, `instrumentation.ts`). É a ÚNICA
 * fonte de URL absoluta do portal.
 */
export function getSiteUrl(env: Record<string, string | undefined> = process.env): string {
  return siteUrl(env);
}

/**
 * URL absoluta para um path que começa com `/`. Sem `SITE_URL` (dev/E2E),
 * devolve o próprio path (relativo) — o mesmo comportamento do sitemap
 * atual. Em produção `assertSiteUrlForProduction` garante que não chega aqui.
 */
export function absoluteUrl(path: string, siteUrlOverride = getSiteUrl()): string {
  if (!path.startsWith('/')) {
    throw new RangeError(`absoluteUrl: o path deve começar com "/" (${path})`);
  }
  return siteUrlOverride === '' ? path : `${siteUrlOverride}${path}`;
}
