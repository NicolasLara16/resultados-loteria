import { NextResponse, type NextRequest } from 'next/server';

import { classifyRoute, createNonce, securityHeaders } from '@/lib/security/headers';

/**
 * Next.js 16 renomeou "middleware" para "proxy" (mesma função). Este arquivo
 * corresponde ao `middleware.ts` citado em docs/06 §1.1.
 * Aplica headers/CSP por classe de rota (D21): informativo | ferramentas | api.
 */
export function proxy(request: NextRequest) {
  const isDev = process.env.NODE_ENV === 'development';
  const routeClass = classifyRoute(request.nextUrl.pathname);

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
