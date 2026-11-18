/**
 * URL pública canônica do portal (docs/18 §1.1, D62; etapa A da Fase 04).
 *
 * - Fonte ÚNICA: a variável `SITE_URL`. Canonical, sitemap, robots, JSON-LD
 *   e OG usam só esta origem — NUNCA o cabeçalho `Host`/`X-Forwarded-Host`
 *   do request (anti cache poisoning / Host header injection, docs/18 §3.4).
 * - Formato aceito: só a ORIGEM (`https://dominio`), sem caminho, query,
 *   fragmento ou credenciais. `http:` só para loopback (E2E/Lighthouse
 *   locais: `http://127.0.0.1:3000`).
 * - Produção: obrigatória e válida — o servidor recusa subir sem ela
 *   (`src/instrumentation.ts`) e a imagem Docker exige o build-arg.
 * - Fora de produção (dev/testes) e ausente: `''` (URLs relativas), como antes.
 *
 * Domínio puro, sem Next/React: usável por páginas, rotas e testes.
 */

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export type SiteUrlCheck = { ok: true; origin: string } | { ok: false; reason: string };

/** Valida e normaliza `SITE_URL` para a origem (sem barra final). */
export function parseSiteUrl(raw: string | undefined): SiteUrlCheck {
  if (raw === undefined || raw.trim() === '') {
    return { ok: false, reason: 'SITE_URL ausente' };
  }
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, reason: 'SITE_URL não é uma URL válida' };
  }
  if (url.username !== '' || url.password !== '') {
    return { ok: false, reason: 'SITE_URL não pode conter credenciais' };
  }
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    return { ok: false, reason: 'SITE_URL deve ser só a origem (sem caminho, query ou fragmento)' };
  }
  if (url.protocol === 'https:') {
    return { ok: true, origin: url.origin };
  }
  if (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)) {
    return { ok: true, origin: url.origin };
  }
  return { ok: false, reason: 'SITE_URL deve usar https: (http: só em loopback local)' };
}

/**
 * Origem canônica para montar URLs absolutas; `''` quando ausente/inválida
 * (só possível fora de produção — em produção o servidor não sobe sem ela).
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const check = parseSiteUrl(env.SITE_URL);
  return check.ok ? check.origin : '';
}

/** `metadataBase` dos root layouts (D21): `undefined` sem `SITE_URL` válida. */
export function metadataBaseUrl(
  env: Record<string, string | undefined> = process.env,
): URL | undefined {
  const origin = siteUrl(env);
  return origin === '' ? undefined : new URL(origin);
}

/**
 * Guarda de produção (D62): lança se `NODE_ENV=production` e `SITE_URL`
 * estiver ausente/inválida. Chamada no start do servidor (instrumentation).
 */
export function assertSiteUrlForProduction(
  env: Record<string, string | undefined> = process.env,
): void {
  if (env.NODE_ENV !== 'production') {
    return;
  }
  const check = parseSiteUrl(env.SITE_URL);
  if (!check.ok) {
    throw new Error(
      `${check.reason}: defina SITE_URL (ex.: https://dominio) — obrigatória em produção (docs/00 D62)`,
    );
  }
}
