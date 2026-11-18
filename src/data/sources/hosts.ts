/**
 * Hosts externos PERMITIDOS para a ingestão (docs/00 D11, docs/08 M1/B5).
 * Ficam fixos no código e nunca vêm de variável de ambiente, query ou input.
 * Só a CLI de ingestão (C1) usa este módulo; nenhum código de cliente o importa.
 */
export const ALLOWED_SOURCES = Object.freeze({
  caixaPrimary: 'https://servicebus2.caixa.gov.br/portaldeloterias/api',
  caixaSecondary: 'https://servicebus3.caixa.gov.br/portaldeloterias/api',
  communityLoteriasApi: 'https://loteriascaixa-api.herokuapp.com/api',
  communityGuidi: 'https://api.guidi.dev.br/loteria',
} as const);

export type SourceId = keyof typeof ALLOWED_SOURCES;

export const ALLOWED_HOSTNAMES: ReadonlySet<string> = new Set(
  Object.values(ALLOWED_SOURCES).map((base) => new URL(base).hostname),
);

/**
 * F7 — lista oficial dos 80 times do coração da Timemania (docs/14 §2.1;
 * autorização do usuário em 2026-11-18): host `www.caixa.gov.br` RESTRITO
 * POR CAMINHO — só a página de downloads da Timemania e os arquivos sob o
 * prefixo `/Downloads/loterias-timemania/`. NÃO entra em `ALLOWED_HOSTNAMES`
 * (a ingestão da API não muda); o cliente (`http.ts`) só aceita este host
 * com `allowedHostnames` explícito E caminho validado aqui.
 */
export const TIMEMANIA_F7 = Object.freeze({
  host: 'www.caixa.gov.br',
  /** Página oficial de downloads (descoberta do arquivo vigente). */
  downloadsPage: 'https://www.caixa.gov.br/site/Paginas/downloads.aspx',
  /** Prefixo dos arquivos da lista de times (PDF vigente). */
  downloadsPrefix: '/Downloads/loterias-timemania/',
});

export type F7UrlCheck = { ok: true; url: URL } | { ok: false; reason: string };

/**
 * Valida uma URL F7 contra a allowlist RESTRICTA: só `https:`, porta 443,
 * host exato `www.caixa.gov.br`, sem credenciais, sem traversal (`..`) e
 * caminho = página de downloads OU prefixo de arquivos da Timemania.
 */
export function checkTimemaniaF7Url(value: string): F7UrlCheck {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: 'URL ilegível' };
  }
  if (url.protocol !== 'https:') {
    return { ok: false, reason: `esquema proibido: ${url.protocol} (só https:)` };
  }
  if (url.port !== '' && url.port !== '443') {
    return { ok: false, reason: `porta proibida: ${url.port || '(vazia?)'} (só 443)` };
  }
  if (url.hostname.toLowerCase() !== TIMEMANIA_F7.host) {
    return { ok: false, reason: `host fora da allowlist F7: ${url.hostname}` };
  }
  if (url.username !== '' || url.password !== '') {
    return { ok: false, reason: 'credenciais na URL' };
  }
  if (url.search !== '' || url.hash !== '') {
    return { ok: false, reason: 'query/fragmento não permitidos na allowlist F7' };
  }
  if (url.pathname.split('/').includes('..')) {
    return { ok: false, reason: `caminho com traversal: ${url.pathname}` };
  }
  const path = url.pathname;
  const allowed =
    path === '/site/Paginas/downloads.aspx' || path.startsWith(TIMEMANIA_F7.downloadsPrefix);
  if (!allowed) {
    return {
      ok: false,
      reason: `caminho fora da allowlist F7: ${path} (só ${'/site/Paginas/downloads.aspx'} ou ${TIMEMANIA_F7.downloadsPrefix}*)`,
    };
  }
  return { ok: true, url };
}
