/**
 * Validação do plano e leitura de corpo com limite para a CLI de captura
 * (`scripts/captura-fixtures.mjs`) — extraída para módulo importável
 * (achado BAIXO do auditor-seg no ciclo 3.1, docs/13): o plano antes só
 * conferia `hostname`, sem `https:`/porta 443/caminho fixo, e o corpo era
 * lido INTEIRO (`arrayBuffer()`) antes do limite ser comparado.
 *
 * Regras (docs/00 D11, docs/12 §6, regra 7 da equipe):
 * - SÓ `https:`, porta 443 (ou padrão), host E caminho da allowlist fixa
 *   em código (nunca variável de ambiente/input do visitante);
 * - sem credenciais na URL e sem traversal (`..`) no caminho;
 * - o corpo é lido em stream com ABORT no limite (`maxBytes`), sem alocar
 *   resposta inteira antes de comparar.
 *
 * Módulo PURO: sem I/O de rede/arquivo. FORA do alcance do build da CLI
 * (o `tsconfig.cli.json` compila apenas os scripts .ts) e da imagem Docker
 * (que copia só `dist/cli`) — o operador executa o `.mjs` direto no Node.
 */

/** Hosts permitidos (docs/01 §1/§3; iguais aos de `src/data/sources/hosts.ts`). */
export const ALLOWED_HOSTS = Object.freeze(
  new Set([
    'servicebus2.caixa.gov.br',
    'servicebus3.caixa.gov.br',
    'api.guidi.dev.br',
    'loteriascaixa-api.herokuapp.com',
    // F7 (lista oficial dos 80 times do coração da Timemania; autorização do
    // usuário em 2026-11-18): host RESTRITO POR CAMINHO abaixo.
    'www.caixa.gov.br',
  ]),
);

/**
 * Prefixos de CAMINHO permitidos por host (D11: caminhos fixos em código).
 * O hostname sozinho não basta: `https://<host>/<caminho-livre>` é recusado.
 * www.caixa.gov.br: SÓ a página de downloads da Timemania (exata) e os
 * arquivos sob `/Downloads/loterias-timemania/` (F7).
 */
export const ALLOWED_PATH_PREFIXES = Object.freeze({
  'servicebus2.caixa.gov.br': ['/portaldeloterias/api/'],
  'servicebus3.caixa.gov.br': ['/portaldeloterias/api/'],
  'api.guidi.dev.br': ['/loteria/'],
  'loteriascaixa-api.herokuapp.com': ['/api/'],
  'www.caixa.gov.br': ['/site/Paginas/downloads.aspx', '/Downloads/loterias-timemania/'],
});

/** Limite padrão por GET (JSON de concurso): 1 MB (docs/00 D11). */
export const DEFAULT_MAX_BYTES = 1_000_000;

/** Resultado da validação de URL: `{ ok: true, url }` ou `{ ok: false, reason }`. */
export function validatePlanUrl(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return { ok: false, reason: 'url ausente ou não textual' };
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: 'url ilegível' };
  }
  if (url.protocol !== 'https:') {
    return { ok: false, reason: `esquema proibido: ${url.protocol}` };
  }
  if (url.port !== '' && url.port !== '443') {
    return { ok: false, reason: `porta proibida: ${url.port || '(vazia?)'}` };
  }
  if (url.username !== '' || url.password !== '') {
    return { ok: false, reason: 'credenciais na URL' };
  }
  const host = url.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) {
    return { ok: false, reason: `host fora da allowlist: ${host}` };
  }
  const path = url.pathname;
  const prefixes = ALLOWED_PATH_PREFIXES[host] ?? [];
  if (!prefixes.some((prefix) => path.startsWith(prefix))) {
    return { ok: false, reason: `caminho fora da allowlist: ${path}` };
  }
  if (path.split('/').includes('..')) {
    return { ok: false, reason: `caminho com traversal: ${path}` };
  }
  return { ok: true, url };
}

/**
 * Valida UM item do plano (`{ file, url, maxBytes?, locate? }`): arquivo
 * relativo e seguro (sem `..`, `.json`), URL completa pela `validatePlanUrl`,
 * `maxBytes` inteiro positivo e `locate` booleano opcional.
 */
export function validatePlanItem(item) {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) {
    return { ok: false, reason: 'item do plano não é objeto' };
  }
  const { file, url, maxBytes, locate } = item;
  if (typeof file !== 'string' || file.length === 0) {
    return { ok: false, reason: 'file ausente ou não textual' };
  }
  if (!file.endsWith('.json')) {
    return { ok: false, reason: `file sem extensão .json: ${file}` };
  }
  // Caminho relativo e contido: sem raiz (/, drive) e sem traversal (`..`).
  if (/^([a-zA-Z]:[\\/]|\/|\\\\)/.test(file)) {
    return { ok: false, reason: `file absoluto: ${file}` };
  }
  if (file.split(/[\\/]/).includes('..')) {
    return { ok: false, reason: `file com traversal: ${file}` };
  }
  const urlCheck = validatePlanUrl(url);
  if (!urlCheck.ok) {
    return { ok: false, reason: `url inválida para ${file}: ${urlCheck.reason}` };
  }
  if (maxBytes !== undefined) {
    if (typeof maxBytes !== 'number' || !Number.isInteger(maxBytes) || maxBytes <= 0) {
      return { ok: false, reason: `maxBytes inválido: ${String(maxBytes)}` };
    }
  }
  if (locate !== undefined && typeof locate !== 'boolean') {
    return { ok: false, reason: `locate inválido: ${String(locate)}` };
  }
  return { ok: true };
}

/**
 * Lê o corpo em stream ABORTANDO no limite: acumula chunks até `maxBytes`
 * bytes e, ao exceder, CANCELA o stream e devolve `tooBig: true` — sem alocar
 * a resposta inteira (o limite é aplicado DURANTE a leitura).
 * `body`: `ReadableStream` (web) async-iterável, ou outro async iterable de
 * chunks `Uint8Array`; `null`/`undefined` devolve corpo vazio.
 */
export async function collectBodyWithLimit(body, maxBytes) {
  if (body === null || body === undefined) {
    return { tooBig: false, bytes: 0, body: '' };
  }
  if (typeof maxBytes !== 'number' || !Number.isInteger(maxBytes) || maxBytes <= 0) {
    return { tooBig: false, bytes: 0, body: '', error: 'maxBytes inválido' };
  }
  let total = 0;
  const chunks = [];
  try {
    for await (const chunk of body) {
      const size = chunk.byteLength ?? Buffer.byteLength(chunk);
      total += size;
      if (total > maxBytes) {
        try {
          await body.cancel?.();
        } catch {
          // cancelamento best-effort: a leitura já parou
        }
        return { tooBig: true, bytes: total, body: '' };
      }
      chunks.push(chunk);
    }
  } catch (err) {
    return { tooBig: false, bytes: total, body: '', error: String(err).slice(0, 200) };
  }
  const buffer = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  return { tooBig: false, bytes: total, body: buffer.toString('utf8') };
}
