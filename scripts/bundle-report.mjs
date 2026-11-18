/**
 * Relatório e orçamento de JS por rota (docs/18 §2.3, etapa G; D61).
 *
 * Lê `.next/diagnostics/route-bundle-stats.json` (gerado pelo `next build`
 * do Next 16: chunks de first-load por rota), comprime cada chunk com gzip
 * (nível 9) e brotli, soma por rota e compara com o orçamento:
 *   - `(ferramentas)` — `/conferir` e `/[loteria]/conferir`;
 *   - institucionais (`/sobre`, `/contato`, `/termos-de-uso`,
 *     `/politica-de-privacidade`);
 *   - demais rotas informativas (valores em `BUDGET_KB`).
 * O orçamento vale sobre o GZIP (o que a CDN/servidor entrega por padrão) e
 * tem DUAS medidas (docs/00 D67, medição de 18/11):
 *   - TOTAL de first-load (framework + app);
 *   - DELTA da aplicação: só os chunks que NÃO são comuns a todas as rotas
 *     (o piso do framework — React 19 + runtime do Next 16 — fica fora do
 *     nosso controle; o delta é o que o código do portal acrescenta).
 * Rotas internas (`/_not-found`, `/_global-error`, `/api/*`, sitemap,
 * robots, ícones e imagens OG) ficam fora.
 *
 * Sem dependências: só Node. Uso: `npm run build && node scripts/bundle-report.mjs`
 * (sai 1 se alguma rota passar do orçamento; `--json` imprime o relatório).
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';

/**
 * Orçamentos em KB gzip (docs/18 §2.3 revisado pela D67 com a medição de
 * 18/11: piso do framework ≈ 128 KB, então os 90 KB originais eram inviáveis
 * no App Router do Next 16).
 */
export const BUDGET_KB = {
  informativo: { total: 140, delta: 12 },
  institucional: { total: 135, delta: 6 },
  ferramentas: { total: 160, delta: 30 },
};

const STATS = join('.next', 'diagnostics', 'route-bundle-stats.json');
const INSTITUCIONAIS = new Set([
  '/sobre',
  '/contato',
  '/termos-de-uso',
  '/politica-de-privacidade',
]);

function classify(route) {
  if (/(^|\/)conferir$/.test(route)) return 'ferramentas';
  if (INSTITUCIONAIS.has(route)) return 'institucional';
  return 'informativo';
}

function ignored(route) {
  return (
    route.startsWith('/_') ||
    route.startsWith('/api/') ||
    /(sitemap|robots|icon|opengraph-image|twitter-image|manifest)/.test(route)
  );
}

if (!existsSync(STATS)) {
  console.error(`bundle-report: ${STATS} ausente — rode \`npm run build\` antes.`);
  process.exit(2);
}

const stats = JSON.parse(readFileSync(STATS, 'utf8'));
const sizes = new Map();
function sizeOf(chunk) {
  const path = chunk.replace(/\\/g, '/');
  if (!sizes.has(path)) {
    const buf = readFileSync(path);
    sizes.set(path, {
      raw: buf.length,
      gzip: gzipSync(buf, { level: 9 }).length,
      brotli: brotliCompressSync(buf).length,
    });
  }
  return sizes.get(path);
}

const pages = stats.filter((entry) => !ignored(entry.route));
/** Chunks comuns a TODAS as rotas = piso do framework (fora do delta). */
const shared = new Set(
  pages.length === 0
    ? []
    : pages[0].firstLoadChunkPaths.filter((c) =>
        pages.every((e) => e.firstLoadChunkPaths.includes(c)),
      ),
);

const rows = [];
for (const entry of pages) {
  const cls = classify(entry.route);
  let raw = 0;
  let gzip = 0;
  let brotli = 0;
  let delta = 0;
  for (const chunk of entry.firstLoadChunkPaths) {
    const s = sizeOf(chunk);
    raw += s.raw;
    gzip += s.gzip;
    brotli += s.brotli;
    if (!shared.has(chunk)) delta += s.gzip;
  }
  const budget = BUDGET_KB[cls];
  const gzipKB = gzip / 1024;
  const deltaKB = delta / 1024;
  rows.push({
    route: entry.route,
    class: cls,
    rawKB: +(raw / 1024).toFixed(1),
    gzipKB: +gzipKB.toFixed(1),
    deltaKB: +deltaKB.toFixed(1),
    brotliKB: +(brotli / 1024).toFixed(1),
    budget,
    ok: gzipKB <= budget.total && deltaKB <= budget.delta,
  });
}
rows.sort((a, b) => b.gzipKB - a.gzipKB);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  for (const r of rows) {
    console.log(
      `${r.ok ? 'OK  ' : 'ACIMA'} ${r.route.padEnd(42)} ${r.class.padEnd(13)} ` +
        `gzip ${String(r.gzipKB).padStart(6)}/${r.budget.total} KB · app ${String(r.deltaKB).padStart(5)}/${r.budget.delta} KB · br ${r.brotliKB} KB · raw ${r.rawKB} KB`,
    );
  }
}
const over = rows.filter((r) => !r.ok);
if (over.length > 0) {
  console.error(`bundle-report: ${over.length} rota(s) acima do orçamento (docs/18 §2.3).`);
  process.exit(1);
}
console.log(`bundle-report: ${rows.length} rotas dentro do orçamento.`);
