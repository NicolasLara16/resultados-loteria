import { NextResponse, type NextRequest } from 'next/server';

import { classifyRoute, createNonce, securityHeaders } from '@/lib/security/headers';
import {
  clientIdentifier,
  isRateLimitedRoute,
  rateLimitedResponse,
  rateLimitConfigFromEnv,
  sharedRateLimiter,
} from '@/lib/security/rate-limit';

/**
 * Next.js 16 renomeou "middleware" para "proxy" (mesma função). Este arquivo
 * corresponde ao `middleware.ts` citado em docs/06 §1.1.
 * Aplica headers/CSP por classe de rota (D21): informativo | ferramentas | api.
 *
 * M-2 (docs/13 "M auditoria final"): rate limit em memória para as rotas
 * CARAS (caminho /api/ e /conferir ou /<loteria>/conferir) — 429 com
 * `Retry-After`. É defesa em
 * PROFUNDIDADE: a borda (Cloudflare/Traefik, docs/21 §5) continua
 * obrigatória. Páginas informativas NUNCA são limitadas (docs/21 §5). O IP
 * só vem de proxy confiável (`TRUST_PROXY=1`); nada é logado (docs/04).
 */
export function proxy(request: NextRequest) {
  const isDev = process.env.NODE_ENV === 'development';
  const routeClass = classifyRoute(request.nextUrl.pathname);

  if (isRateLimitedRoute(routeClass)) {
    const config = rateLimitConfigFromEnv();
    const limiter = sharedRateLimiter();
    const identifier = clientIdentifier(request.headers, config);
    const verdict = limiter.check(identifier, routeClass === 'api' ? config.api : config.conferir);
    if (!verdict.allowed) {
      // Fecho M-2: o 429 sai com os MESMOS securityHeaders/CSP da classe
      // (antes retornava antes de `securityHeaders`), corpo fixo, `no-store`
      // e `Retry-After`.
      return rateLimitedResponse(
        routeClass as 'api' | 'ferramentas',
        verdict.retryAfterSeconds,
        isDev,
      );
    }
  }

  if (routeClass === 'ferramentas') {
    const nonce = createNonce();
    const headers = securityHeaders('ferramentas', { nonce, isDev });
    const csp = headers['Content-Security-Policy'] ?? '';

    // O Next lê a CSP do request para aplicar o nonce aos próprios scripts.
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-nonce', nonce);
    requestHeaders.set('Content-Security-Policy', csp);

    const response = NextResponse.next({ request: { headers: requestHeaders } });
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
    return response;
  }

  const response = NextResponse.next();
  for (const [name, value] of Object.entries(securityHeaders(routeClass, { isDev }))) {
    response.headers.set(name, value);
  }
  return response;
}

export const config = {
  matcher: [
    // Tudo, exceto assets estáticos com hash e o favicon.
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
