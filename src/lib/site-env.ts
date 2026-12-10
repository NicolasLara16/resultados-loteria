/**
 * Modo de homologação (Fase 05, item E2; docs/21 §10): a env `SITE_ENV`
 * seleciona o modo de indexação em RUNTIME — o MESMO build atende produção e
 * homologação (o que depende de runtime vai no proxy/headers, nunca no build;
 * páginas estáticas/ISR são geradas no build, logo nada de indexação pode
 * ser decidido nelas).
 *
 * - `SITE_ENV` ausente ou `production` → comportamento atual (indexável);
 * - `SITE_ENV=staging` → homologação:
 *   - `X-Robots-Tag: noindex, nofollow, noarchive` em TODAS as respostas
 *     (aplicado por `securityHeaders`, que cobre as 3 classes de rota e o 429);
 *   - `/robots.txt` servido pelo proxy com `Disallow: /` e SEM `Sitemap`;
 *   - `/sitemap.xml` → 404;
 *   - `canonical` continua apontando ao `SITE_URL` (intacto).
 *
 * Única env nova: `SITE_ENV` (repasse ao .env.example é do op-logica).
 * Nunca há segredo aqui: o modo é público por natureza (cabeçalho visível).
 */

export const STAGING_ROBOTS_HEADER = 'X-Robots-Tag';
export const STAGING_ROBOTS_HEADER_VALUE = 'noindex, nofollow, noarchive';

export type EnvLike = Record<string, string | undefined>;

/** `true` SOMENTE com `SITE_ENV=staging`; ausente/`production`/outro → produção. */
export function isStagingEnv(env: EnvLike = process.env): boolean {
  return env.SITE_ENV === 'staging';
}

/**
 * Classifica a rota interceptada em staging (caminho já normalizado:
 * minúsculas e sem barra final). `robots`/`sitemap` são servidos pelo proxy
 * em staging (runtime, independente de build); `null` segue o fluxo normal.
 */
export function rotaDeIndexacaoEmStaging(pathname: string): 'robots' | 'sitemap' | null {
  const p = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (p === '/robots.txt') return 'robots';
  if (p === '/sitemap.xml') return 'sitemap';
  return null;
}

/**
 * Corpo do robots.txt de homologação: bloqueia TUDO e omite `Sitemap`
 * (docs/21 §10). Nunca menciona o sitemap de produção.
 */
export function robotsTxtStaging(): string {
  return 'User-agent: *\nDisallow: /\n';
}
