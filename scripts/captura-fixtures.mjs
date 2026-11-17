/**
 * Captura reutilizável de fixtures autorizadas (docs/12 §6, docs/14 §4.0):
 * executa uma LISTA de GETs de leitura, sequencial, 1 req/5 s global, e grava
 * `tests/fixtures/<id>/<n>.<fonte>.json` + `<n>.<fonte>.meta.json`
 * ({httpStatus, url, sha256, fetchedAt}), igual às fixtures da Mega-Sena.
 *
 * Regras (docs/12 §6 / regra 7 da equipe; endurecimento do achado BAIXO do
 * auditor-seg no ciclo 3.1, docs/13 — validação extraída para
 * `scripts/lib/captura-plan.mjs`):
 * - SÓ `https:`, porta 443 (ou padrão), hosts E CAMINHOS da allowlist fixa em
 *   código (`scripts/lib/captura-plan.mjs`) — plano inválido ABORTA (exit 64);
 * - GET de leitura, redirect: 'error', timeout e limite de bytes APLICADO EM
 *   STREAM (a leitura aborta ao exceder `maxBytes`, sem alocar a resposta
 *   inteira);
 * - PARADA IMEDIATA em 403/captcha/ShieldSquare (nada de contornar);
 * - espaçamento ≥ 5 s entre GETs (1 req/5 s global, sequencial); cada GET é
 *   logado (URL, status, horário).
 * - Não é alcançável pelo build (`tsconfig.cli.json` compila só `scripts/*.ts`)
 *   nem pela imagem Docker (`Dockerfile` copia só `dist/cli`).
 *
 * Uso: node scripts/captura-fixtures.mjs <plano.json>
 * Plano: [{ "file": "tests/fixtures/lotofacil/3826.caixa.json", "url": "https://..." }, ...]
 */

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { readFile } from 'node:fs/promises';

import { collectBodyWithLimit, DEFAULT_MAX_BYTES, validatePlanItem } from './lib/captura-plan.mjs';

const TIMEOUT_MS = 15_000;
const SPACING_MS = 5_000; // 1 req/5 s global
const UA = 'portal-loterias-ingest/1'; // genérico, sem contato (docs/09 §4.3)

/** ISO com fuso -03:00 (o projeto opera em America/Sao_Paulo, sem DST). */
function nowIsoBr() {
  const d = new Date(Date.now() - 3 * 3600_000);
  return `${d.toISOString().slice(0, 19)}-03:00`;
}

/** Lê o plano (JSON: [{file, url, maxBytes?, locate?}, ...]) e valida CADA item. */
const planPath = process.argv[2];
if (!planPath) {
  console.error('uso: node scripts/captura-fixtures.mjs <plano.json>');
  process.exit(64);
}
let plan;
try {
  plan = JSON.parse(await readFile(planPath, 'utf8'));
} catch (err) {
  console.error(`plano ilegível: ${String(err).slice(0, 200)}`);
  process.exit(64);
}
if (!Array.isArray(plan) || plan.length === 0) {
  console.error('plano vazio');
  process.exit(64);
}
for (const item of plan) {
  const check = validatePlanItem(item);
  if (!check.ok) {
    console.error(`plano inválido: ${check.reason}`);
    process.exit(64);
  }
}

const log = (event, fields = {}) => {
  process.stdout.write(`${JSON.stringify({ ts: nowIsoBr(), event, ...fields })}\n`);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** GET de leitura educado, com timeout e limite de bytes EM STREAM. */
async function fetchOnce(url, maxBytes) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'error',
      headers: { Accept: 'application/json', 'User-Agent': UA },
      signal: controller.signal,
    });
    const status = response.status;
    // NOTA (docs/00 §9): a CAIXA envia headers ShieldSquare-Response/X-Azion-*
    // TAMBÉM em respostas 200 válidas — não são um bloqueio. Parar somente em
    // 403/429 ou em corpo de desafio de captcha (HTML), nunca no header solto.
    if (status === 403 || status === 429) {
      return { status, blocked: true, body: '', bytes: 0, ms: Date.now() - started };
    }
    // Leitura em stream com abort no limite (nunca `arrayBuffer()` completo):
    // o excesso é detectado DURANTE a leitura, que é cancelada no ato.
    const read = await collectBodyWithLimit(response.body, maxBytes);
    if (read.error !== undefined) {
      return {
        status: 0,
        blocked: false,
        body: '',
        bytes: read.bytes,
        ms: Date.now() - started,
        error: read.error,
      };
    }
    if (read.tooBig) {
      return {
        status,
        blocked: false,
        body: '',
        bytes: read.bytes,
        ms: Date.now() - started,
        tooBig: true,
      };
    }
    return {
      status,
      blocked: false,
      body: read.body,
      bytes: read.bytes,
      ms: Date.now() - started,
      shieldBody: /shieldsquare|captcha|verifying you are human/i.test(read.body.slice(0, 2000)),
    };
  } catch (err) {
    return {
      status: 0,
      blocked: false,
      body: '',
      bytes: 0,
      ms: Date.now() - started,
      error: String(err).slice(0, 200),
    };
  } finally {
    clearTimeout(timer);
  }
}

let stopped = false;
let index = 0;
for (const item of plan) {
  if (stopped) break;
  index += 1;
  // Dupla checagem defensiva (o plano já foi validado inteiro no início).
  const check = validatePlanItem(item);
  if (!check.ok) {
    log('captura.plano_invalido', { file: item?.file, reason: check.reason });
    process.exit(64);
  }
  if (existsSync(item.file)) {
    log('captura.ja_existe', { file: item.file, url: item.url });
    continue; // idempotente: não re-baixa o que já está capturado
  }
  if (index > 1) {
    await sleep(SPACING_MS);
  }
  const result = await fetchOnce(item.url, item.maxBytes ?? DEFAULT_MAX_BYTES);
  const sha256 = result.body ? createHash('sha256').update(result.body, 'utf8').digest('hex') : '';
  log('captura.get', {
    url: item.url,
    httpStatus: result.status,
    bytes: result.bytes,
    ms: result.ms,
    fetchedAt: nowIsoBr(),
    file: item.file,
  });
  if (result.blocked || result.shieldBody) {
    log('captura.bloqueado', {
      url: item.url,
      httpStatus: result.status,
      reason: result.blocked ? 'status anti-bot/403' : 'ShieldSquare/captcha no corpo',
    });
    stopped = true; // PARAR e reportar (nada de contornar)
    break;
  }
  if (result.error !== undefined) {
    log('captura.erro_rede', { url: item.url, error: result.error });
    continue;
  }
  if (result.status !== 200) {
    log('captura.http_nao_200', { url: item.url, httpStatus: result.status });
    continue;
  }
  if (result.tooBig) {
    log('captura.grande_demais', { url: item.url, bytes: result.bytes });
    continue;
  }
  let parsed;
  try {
    parsed = JSON.parse(result.body);
  } catch {
    log('captura.nao_json', { url: item.url });
    continue;
  }
  // Modo LOCATOR (só leitura, nada é gravado): o histórico completo da
  // loteriascaixa-api (docs/01 §3.1) localiza o nº dos concursos especiais
  // de 2026 pelo flag `concursoEspecial` — sem adivinhar calendário.
  if (item.locate === true) {
    const specials = (Array.isArray(parsed) ? parsed : [])
      .filter((e) => e && e.concursoEspecial === true)
      .map((e) => ({ concurso: e.concurso, data: e.data }));
    log('captura.locate', {
      url: item.url,
      entradas: Array.isArray(parsed) ? parsed.length : 0,
      especiais2026: specials.filter((s) => String(s.data ?? '').endsWith('/2026')),
      especiaisTotal: specials.length,
    });
    continue;
  }
  if (parsed === null || typeof parsed !== 'object') {
    log('captura.json_sem_objeto', { url: item.url });
    continue;
  }
  mkdirSync(dirname(item.file), { recursive: true });
  writeFileSync(item.file, result.body, { encoding: 'utf8' });
  writeFileSync(
    item.file.replace(/\.json$/, '.meta.json'),
    `${JSON.stringify({
      httpStatus: result.status,
      url: item.url,
      sha256,
      fetchedAt: nowIsoBr(),
    })}\n`,
    { encoding: 'utf8' },
  );
  log('captura.salvo', { file: item.file, sha256 });
}

log('captura.summary', { total: plan.length, baixados: index, parado: stopped });
process.exit(stopped ? 1 : 0);
