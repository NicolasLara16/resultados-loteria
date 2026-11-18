/**
 * F7 — DESCOBERTA da lista oficial vigente dos "Times do Coração" da
 * Timemania (docs/14 §2.1; autorização do USUÁRIO em 2026-11-18):
 *
 * - NO MÁXIMO 3 GETs (orçamento fixo em código), ≥ 5 s entre eles;
 * - só URLs validadas pela allowlist F7 (`scripts/lib/captura-plan.mjs`,
 *   mesma regra de `src/data/sources/hosts.ts`): https:, porta 443, host
 *   `www.caixa.gov.br` RESTRITO por caminho (página de downloads da
 *   Timemania ou prefixo `/Downloads/loterias-timemania/`), sem query,
 *   credenciais nem traversal;
 * - GET 1: página de downloads → localiza o link do arquivo vigente
 *   (href/âncora com "time"/"coração") e datas próximas ao link;
 * - GET 2 (se houver candidato): apenas os HEADERS da resposta
 *   (Content-Type/Content-Length/Last-Modified) — o CORPO é cancelado na
 *   hora (o PDF NÃO é baixado nem parseado; tipo inferido do header);
 * - GET 3: reserva para um 2º candidato, se o orçamento permitir;
 * - PARADA e reporte em 401/403/429/captcha/ShieldSquare (regra 7);
 * - NADA é gravado em disco além do log stdout (JSON, um evento por linha).
 *
 * Uso: node scripts/f7-discovery.mjs
 */

import { collectBodyWithLimit, validatePlanUrl } from './lib/captura-plan.mjs';

const TIMEOUT_MS = 15_000;
const SPACING_MS = 5_000;
const UA = 'portal-loterias-ingest/1'; // genérico, sem contato (docs/09 §4.3)
const MAX_GETS = 3; // orçamento do usuário (F7): NO MÁXIMO 3 GETs
const PAGE_BODY_LIMIT = 400_000; // página HTML: leitura limitada em stream

/** ISO com fuso -03:00 (o projeto opera em America/Sao_Paulo, sem DST). */
function nowIsoBr() {
  const d = new Date(Date.now() - 3 * 3600_000);
  return `${d.toISOString().slice(0, 19)}-03:00`;
}

const log = (event, fields = {}) => {
  process.stdout.write(`${JSON.stringify({ ts: nowIsoBr(), event, ...fields })}\n`);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * GET único: devolve {status, headers, body?, bytes, ms, error?, blocked?}.
 * `readBody: false` → o corpo é CANCELADO imediatamente após os headers
 * (nada é baixado; metadados vêm dos headers).
 * Redirect: 'manual' — um 3xx é REPORTADO com o header Location e NUNCA
 * seguido (regra 7 / M1 do docs/08; a descoberta não contorna).
 */
async function fetchOnce(url, { maxBytes, readBody }) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: { Accept: 'text/html,application/json,*/*;q=0.5', 'User-Agent': UA },
      signal: controller.signal,
    });
    const headers = {};
    for (const h of ['content-type', 'content-length', 'last-modified', 'location']) {
      const v = response.headers.get(h);
      if (v !== null) headers[h] = v;
    }
    const status = response.status;
    if (status >= 300 && status < 400) {
      try {
        await response.body?.cancel();
      } catch {
        // cancelamento best-effort
      }
      return { status, headers, redirect: true, bytes: 0, ms: Date.now() - started };
    }
    if (status === 403 || status === 401 || status === 429) {
      try {
        await response.body?.cancel();
      } catch {
        // cancelamento best-effort
      }
      return { status, headers, blocked: true, bytes: 0, ms: Date.now() - started };
    }
    if (!readBody) {
      // NÃO baixar o corpo (PDF): cancela na hora; metadados ficam nos headers.
      try {
        await response.body?.cancel();
      } catch {
        // cancelamento best-effort
      }
      return { status, headers, bytes: 0, ms: Date.now() - started, bodyCanceled: true };
    }
    const read = await collectBodyWithLimit(response.body, maxBytes);
    if (read.error !== undefined) {
      return { status, headers, bytes: read.bytes, ms: Date.now() - started, error: read.error };
    }
    if (read.tooBig) {
      return { status, headers, bytes: read.bytes, ms: Date.now() - started, tooBig: true };
    }
    return {
      status,
      headers,
      bytes: read.bytes,
      ms: Date.now() - started,
      body: read.body,
      shieldBody: /shieldsquare|captcha|verifying you are human/i.test(read.body.slice(0, 2000)),
    };
  } catch (err) {
    const cause =
      err instanceof Error && err.cause !== undefined ? String(err.cause).slice(0, 200) : undefined;
    return {
      status: 0,
      bytes: 0,
      ms: Date.now() - started,
      error: String(err).slice(0, 200),
      cause,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Anchors da página com contexto de datas (dd/mm/aaaa, mm-aaaa, mm/aaaa). */
function extractCandidates(html) {
  const anchors = [];
  const re = /<a\b[^>]*href\s*=\s*"([^"]*)"[^>]*>([\s\S]{0,400}?)<\/a>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    const href = match[1];
    const text = (match[2] ?? '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    anchors.push({ href, text });
  }
  const relevant = anchors.filter(
    ({ href, text }) =>
      /timemania/i.test(href) ||
      /timemania/i.test(text) ||
      /times?\s*do\s*cora/i.test(text) ||
      /cora[çc][ãa]o/i.test(text),
  );
  return relevant.map(({ href, text }) => {
    let url = href;
    try {
      url = new URL(href, 'https://www.caixa.gov.br').toString();
    } catch {
      url = href;
    }
    const dates = [
      ...text.matchAll(/\b\d{2}\/\d{2}\/\d{4}\b|\b\d{2}-\d{4}\b|\b\d{2}\/20\d{2}\b/g),
    ].map((m) => m[0]);
    return { href, url, text: text.slice(0, 200), dates };
  });
}

let gets = 0;
let stopped = false;
let stopReason = '';

function budgetLeft() {
  return MAX_GETS - gets;
}

async function get(url, opts) {
  const check = validatePlanUrl(url);
  if (!check.ok) {
    log('f7.url_recusada', { url, reason: check.reason });
    return null;
  }
  if (gets >= MAX_GETS) {
    log('f7.orcamento_esgotado', { url, maxGets: MAX_GETS });
    return null;
  }
  gets += 1;
  if (gets > 1) {
    await sleep(SPACING_MS); // 1 req/5 s (regra 7)
  }
  const result = await fetchOnce(url, opts);
  log('f7.get', {
    url,
    httpStatus: result.status,
    bytes: result.bytes,
    ms: result.ms,
    contentType: result.headers?.['content-type'],
    contentLength: result.headers?.['content-length'],
    lastModified: result.headers?.['last-modified'],
    location: result.headers?.location,
    bodyCanceled: result.bodyCanceled === true ? true : undefined,
  });
  if (result.redirect === true) {
    // 3xx: REPORTA o destino e NUNCA segue (regra 7/M1). O destino fica
    // registrado para o manager avaliar/autorizar a URL correta.
    stopped = true;
    stopReason = `redirect HTTP ${result.status} → ${result.headers?.location ?? '(sem Location)'} (não seguido)`;
    log('f7.redirect', {
      url,
      httpStatus: result.status,
      location: result.headers?.location ?? null,
      note: 'redirect NUNCA é seguido (regra 7/M1); reporte ao manager para autorizar a URL correta',
    });
    return null;
  }
  if (result.blocked) {
    stopped = true;
    stopReason = `HTTP ${result.status} (anti-bot/401/403/429)`;
    log('f7.bloqueado', { url, httpStatus: result.status, reason: stopReason });
    return null;
  }
  if (result.shieldBody === true) {
    stopped = true;
    stopReason = 'ShieldSquare/captcha no corpo';
    log('f7.bloqueado', { url, reason: stopReason });
    return null;
  }
  if (result.error !== undefined) {
    log('f7.erro_rede', { url, error: result.error, cause: result.cause });
    return null;
  }
  return result;
}

// ── GET 1: página de downloads ───────────────────────────────────────────────
const pageUrl = 'https://www.caixa.gov.br/site/Paginas/downloads.aspx';
const page = await get(pageUrl, { maxBytes: PAGE_BODY_LIMIT, readBody: true });

let candidates = [];
if (page !== null && page.status === 200 && typeof page.body === 'string') {
  candidates = extractCandidates(page.body);
  log('f7.candidatos', {
    total: candidates.length,
    itens: candidates.slice(0, 10).map((c) => ({
      url: c.url,
      texto: c.text,
      datas: c.dates,
    })),
  });
  if (candidates.length === 0) {
    log('f7.sem_candidatos', {
      nota: 'página 200 sem link de time/coração no HTML inicial (pode ser painel dinâmico)',
    });
  }
} else if (page !== null && page.status !== 200) {
  log('f7.pagina_nao_200', { url: pageUrl, httpStatus: page.status });
}

// ── GET 2/3: metadados do(s) arquivo(s) candidato(s), SEM baixar corpo ──────
const outcomes = [];
for (const candidate of candidates.slice(0, budgetLeft())) {
  if (stopped) break;
  const res = await get(candidate.url, { readBody: false }); // corpo CANCELADO (não baixa PDF)
  if (res === null) break;
  const type =
    res.headers?.['content-type'] ??
    (candidate.url.toLowerCase().endsWith('.pdf')
      ? 'application/pdf (inferido pela extensão)'
      : 'indeterminado');
  outcomes.push({
    url: candidate.url,
    httpStatus: res.status,
    contentType: type,
    contentLength: res.headers?.['content-length'] ?? null,
    lastModified: res.headers?.['last-modified'] ?? null,
    datasNoTextoDoLink: candidate.dates,
    textoDoLink: candidate.text.slice(0, 120),
  });
}

log('f7.summary', {
  gets: gets,
  orcamento: MAX_GETS,
  parado: stopped,
  motivoParada: stopped ? stopReason : undefined,
  arquivos: outcomes,
  concluido: outcomes.length > 0 || stopped,
});
process.exit(stopped ? 1 : outcomes.length > 0 ? 0 : 2);
