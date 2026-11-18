/**
 * Hook de inicialização do servidor Next (docs/00 D62; Fase 04, etapa A).
 *
 * Recusa SUBIR o servidor de produção sem `SITE_URL` válida: canonical,
 * sitemap, robots e OG nunca podem cair em URL relativa nem vir do cabeçalho
 * `Host`. Não roda no `next build` (fase de build) — lá a garantia vem do
 * build-arg obrigatório do Dockerfile.
 */
import { assertSiteUrlForProduction } from './lib/site-url';

export function register(): void {
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    return;
  }
  assertSiteUrlForProduction(process.env);
}
