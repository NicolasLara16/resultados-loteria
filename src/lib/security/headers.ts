/**
 * Headers de segurança por CLASSE de rota (docs/00 D21, docs/06 §1.1, docs/08 M6).
 * Módulo puro (sem dependência de Next) para ser testado em unidade.
 */

import { isStagingEnv, STAGING_ROBOTS_HEADER_VALUE } from '@/lib/site-env';

export type RouteClass = 'informativo' | 'ferramentas' | 'api';

/** `/conferir` e `/<loteria>/conferir` (com ou sem barra final) são ferramentas. */
const FERRAMENTAS_RE = /^\/(?:[a-z0-9-]+\/)?conferir\/?$/;

/**
 * Normalização CONSERVADORA do pathname para a classificação usada pelo
 * rate limit (fecho M-2, reauditoria docs/13): `/Conferir`, `/API/`,
 * barras duplicadas, barra final e segmentos percent-encodados
 * (`%63onferir`, `%2e`) NÃO podem escapar da classe cara por caixa/encoding.
 * - `decodeURIComponent` por URL inteira com try/catch: falha de decodificação
 *   (obfuscação) → `null` = o chamador trata como MAIS restritivo
 *   (ferramentas);
 * - lowercase; colapsa barras duplicadas; remove barra final (menos a raiz);
 * - segmentos de traversal (`..`/`.` após decodificar) → `null` (restritivo).
 *
 * Puro; o `classifyRoute` consome. Rotas informativas legítimas NÃO mudam
 * (tabela em headers.test.ts: `como-conferir`, `conferir-algo` etc.).
 */
export function normalizePathname(raw: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null; // encoding inválido = obfuscação: mais restritivo
  }
  const lower = decoded.toLowerCase();
  const segments = lower.split('/').filter((s) => s.length > 0);
  if (segments.includes('..') || segments.includes('.')) {
    return null; // traversal: mais restritivo
  }
  const path = `/${segments.join('/')}`;
  return path === '/' ? '/' : path;
}

export function classifyRoute(pathname: string): RouteClass {
  const path = normalizePathname(pathname);
  if (path === null) {
    return 'ferramentas'; // obfuscação/traversal: classe MAIS restritiva
  }
  if (path === '/api' || path.startsWith('/api/')) return 'api';
  if (FERRAMENTAS_RE.test(path)) return 'ferramentas';
  return 'informativo';
}

const PERMISSIONS_POLICY = [
  'camera=()',
  'microphone=()',
  'geolocation=()',
  'payment=()',
  'usb=()',
  'browsing-topics=()',
].join(', ');

function join(directives: string[]): string {
  return directives.join('; ');
}

export function ferramentasCsp(nonce: string, isDev: boolean): string {
  return join([
    "default-src 'self'",
    // 'unsafe-eval' só em desenvolvimento (React dev tooling); nunca em produção.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "worker-src 'self'",
    "manifest-src 'self'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ]);
}

/**
 * Política base das páginas informativas (ISR, sem nonce). `'unsafe-inline'` em
 * script-src é risco aceito na D21 (scripts inline de hidratação do Next; sem
 * apostas nessas páginas). Hosts de AdSense/CMP NÃO entram aqui: ficarão só em
 * Content-Security-Policy-Report-Only até o gate de anúncios (C5, M6).
 */
export function informativoCsp(isDev: boolean): string {
  return join([
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ]);
}

export const API_CSP = "default-src 'none'; frame-ancestors 'none'";

export interface SecurityHeaders {
  [name: string]: string;
}

export function securityHeaders(
  routeClass: RouteClass,
  opts: {
    nonce?: string;
    isDev: boolean;
    /** Injetável nos testes; por padrão lê o processo (SITE_ENV, docs/21 §10). */
    env?: Record<string, string | undefined>;
  },
): SecurityHeaders {
  const env = opts.env ?? process.env;
  const common: SecurityHeaders = {
    'X-Content-Type-Options': 'nosniff',
    'Permissions-Policy': PERMISSIONS_POLICY,
  };
  // Homologação (docs/21 §10): X-Robots-Tag em TODAS as classes — o
  // X-Robots-Tag vale para todo tipo de resposta (HTML/JSON/429), ao
  // contrário de <meta robots>, que exigiria toque no build/ISR.
  if (isStagingEnv(env)) {
    common['X-Robots-Tag'] = STAGING_ROBOTS_HEADER_VALUE;
  }
  switch (routeClass) {
    case 'ferramentas': {
      if (!opts.nonce) throw new Error('ferramentas exige nonce por resposta');
      return {
        ...common,
        'Content-Security-Policy': ferramentasCsp(opts.nonce, opts.isDev),
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'no-store',
        'X-Frame-Options': 'DENY',
        'Cross-Origin-Opener-Policy': 'same-origin',
      };
    }
    case 'informativo':
      return {
        ...common,
        'Content-Security-Policy': informativoCsp(opts.isDev),
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Frame-Options': 'DENY',
      };
    case 'api':
      return {
        ...common,
        'Content-Security-Policy': API_CSP,
        'Referrer-Policy': 'no-referrer',
      };
  }
}

/** Nonce imprevisível e único por requisição (base64 de um UUID v4 aleatório). */
export function createNonce(): string {
  return btoa(crypto.randomUUID());
}
